// Backup export/restore (M7, ADR-013's BackupExportKey; re-partitioned
// across the three tiers by the vault storage tiering refactor, ADR-015).
// exportVaultBackup gathers the index, personal-data blob, and every site's
// Tier 3 payload into one flat plaintext bundle, plus the CURRENT
// FixedAppSalt -- omitting the salt would let restoreVaultBackup reproduce
// RootSecret correctly but silently derive the WRONG Service Identities
// AND the wrong site-payload keys on the new device (both
// deriveServiceIdentityKeypair and deriveSitePayloadKey are salted with
// FixedAppSalt, not just rootSecret), a correctness bug indistinguishable
// from data loss.
//
// restoreVaultBackup decrypts and validates the bundle FIRST, entirely
// before any write -- a wrong backupPassphrase or corrupted bundle must
// fail with zero side effects, which AES-GCM's own tag check gives for
// free (left unwrapped, exactly like decryptVaultDataWithKey's own
// precedent). The actual write -- including the vaultIndexExists() guard,
// the FixedAppSalt install, and every tier's write -- lives in setup.ts's
// restoreNewVault, not here, so it can be serialized against
// createRootIdentity/persistNewVault through the SAME queue (see setup.ts's
// header comment for the race this closes).

import { z } from 'zod';
import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import type { VaultBackupBundle } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import {
  Bytes32B64Schema,
  ConflictSchema,
  PersonalDataSchema,
  type SitePayload,
  SitePayloadSchema,
  VaultIndexSchema,
} from '../../shared/vault-schema';
import { decryptBlob, encryptBlob, randomBytes } from './crypto';
import { DEFAULT_ARGON2_PARAMS, deriveBackupExportKey } from './keys';
import { addVersions, type VaultSnapshot } from './merge';
import { restoreNewVault, type SitePayloadToWrite } from './setup';
import { readSnapshot, transformVault } from './snapshot';

const ARGON2_SALT_BYTE_LENGTH = 32; // matches FixedAppSalt's own length, no independent reasoning needed for a different size

// The bundle's DECRYPTED plaintext shape -- never crosses the message-
// passing boundary in this form (only the encrypted VaultBackupBundle
// does), so it's validated here rather than in shared/vault-schema.ts
// alongside the wire types. sitePayloads is keyed by origin, not the
// original device's payloadStorageKey -- that value is regenerated fresh
// on restore (setup.ts's SitePayloadToWrite), so there's no reason to carry
// the old one across at all. The byte-length refine on fixedAppSaltB64
// turns a corrupted/hand-edited backup into a clear parse failure instead
// of a salt of the wrong length silently reaching HKDF.
const VaultBackupPayloadSchema = z.object({
  index: VaultIndexSchema,
  personalData: PersonalDataSchema,
  sitePayloads: z.record(z.string(), SitePayloadSchema),
  conflicts: z.array(ConflictSchema).default([]),
  fixedAppSaltB64: Bytes32B64Schema,
});

/** How far ahead of this device's clock a change time in a file may be. */
export const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

function isCanonical(origin: string): boolean {
  try {
    return normalizeOrigin(origin) === origin;
  } catch {
    return false;
  }
}

// Stamp keys are JSON arrays; all but these kinds name a site second.
const SITELESS_KINDS = new Set(['personal', 'custom', 'persona', 'aliasProvider']);

function stampOrigin(key: string): string | undefined {
  const [kind, origin] = z.array(z.string()).parse(JSON.parse(key));
  return kind !== undefined && SITELESS_KINDS.has(kind) ? undefined : origin || undefined;
}

// What the schema cannot say. A file that fails here would be written and then
// break the vault, so none of it is used.
function assertUsable({ index, sitePayloads, conflicts }: VaultSnapshot): void {
  const reject = (why: string) => {
    throw new Error(`Corrupted backup: ${why}`);
  };
  for (const sites of [index.serviceIdentities, sitePayloads]) {
    for (const [origin, site] of Object.entries(sites)) {
      if (site.origin !== origin) reject(`the entry for "${origin}" names another site`);
    }
  }
  const stamps = Object.entries(index.stamps ?? {});
  const origins = [
    ...Object.keys(index.serviceIdentities),
    ...Object.keys(sitePayloads),
    ...Object.keys(index.siteRoots ?? {}),
    ...(index.syntheticSites ?? []),
    ...index.highTrustOrigins,
    ...index.privacyLedger.map((entry) => entry.origin),
    ...index.submissionHistory.map((entry) => entry.origin),
    ...index.policies.map((p) => (p.scope.kind === 'origin' ? p.scope.origin : undefined)),
    ...conflicts.map(({ item }) => ('origin' in item ? (item.origin ?? undefined) : undefined)),
    ...stamps.map(([key]) => stampOrigin(key)),
  ];
  for (const origin of origins) {
    if (origin !== undefined && !isCanonical(origin)) reject(`"${origin}" is not an origin`);
  }
  const latest = Date.now() + CLOCK_SKEW_MS;
  if (stamps.some(([, { at }]) => at > latest)) {
    reject("a change is dated in the future. Check this device's clock");
  }
}

// A version is named before it first leaves the vault, so every file and copy
// calls it the same.
async function readNamedSnapshot(): Promise<VaultSnapshot> {
  const snapshot = await readSnapshot();
  if (addVersions(snapshot, () => '') === snapshot) return snapshot;
  await transformVault(async (current) => addVersions(current, () => crypto.randomUUID()));
  return readSnapshot();
}

export async function exportVaultBackup(backupPassphrase: string): Promise<VaultBackupBundle> {
  const payload = await readNamedSnapshot();

  const argon2Salt = randomBytes(ARGON2_SALT_BYTE_LENGTH); // fresh per export, independent of FixedAppSalt (ADR-013)
  const key = await deriveBackupExportKey(backupPassphrase, argon2Salt, DEFAULT_ARGON2_PARAMS);

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const { iv, ciphertext } = await encryptBlob(key, plaintext);

  return {
    formatVersion: 1,
    kdf: 'argon2id',
    kdfParams: DEFAULT_ARGON2_PARAMS,
    argon2SaltB64: bytesToBase64(argon2Salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(ciphertext),
  };
}

/** Decrypts and validates a whole backup file. Writes nothing. */
export async function openBackup(
  bundle: VaultBackupBundle,
  backupPassphrase: string,
): Promise<VaultSnapshot> {
  const argon2Salt = base64ToBytes(bundle.argon2SaltB64);
  const key = await deriveBackupExportKey(backupPassphrase, argon2Salt, bundle.kdfParams);
  const plaintext = await decryptBlob(
    key,
    base64ToBytes(bundle.ivB64),
    base64ToBytes(bundle.ciphertextB64),
  );
  const backup = VaultBackupPayloadSchema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
  Bytes32B64Schema.parse(backup.index.rootIdentity.rootSecretB64);
  assertUsable(backup);
  for (const origin of Object.keys(backup.index.serviceIdentities)) {
    if (!backup.sitePayloads[origin]) {
      throw new Error(`Corrupted backup: no site payload found for origin "${origin}"`);
    }
  }
  // A file from before versions had names: they get the file's own random IV, so
  // importing it again names them the same.
  return addVersions(backup, () => bundle.ivB64);
}

export async function restoreVaultBackup(
  bundle: VaultBackupBundle,
  backupPassphrase: string,
  newPassphrase: string,
): Promise<void> {
  const { index, personalData, sitePayloads, conflicts, fixedAppSaltB64 } = await openBackup(
    bundle,
    backupPassphrase,
  );

  // Regenerate payloadStorageKey per origin -- the original device's values
  // are meaningless on this device (ADR-015, vault tiering refactor Step 7).
  // Built here, entirely from already-decrypted/validated data, before any
  // write -- restoreNewVault's own queue is what actually serializes the
  // write against a concurrent createRootIdentity, not this step.
  const restoredServiceIdentities = Object.fromEntries(
    Object.entries(index.serviceIdentities).map(([origin, meta]) => [
      origin,
      { ...meta, payloadStorageKey: crypto.randomUUID() },
    ]),
  );

  const sitePayloadsToWrite: SitePayloadToWrite[] = Object.entries(restoredServiceIdentities).map(
    ([origin, meta]) => {
      const payload = sitePayloads[origin] as SitePayload; // checked by openBackup
      return { payloadStorageKey: meta.payloadStorageKey, payload };
    },
  );

  await restoreNewVault(
    { ...index, serviceIdentities: restoredServiceIdentities },
    personalData,
    sitePayloadsToWrite,
    base64ToBytes(fixedAppSaltB64),
    newPassphrase,
    conflicts,
  );
}
