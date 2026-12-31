// Three-tier encrypted vault storage (ADR-015,
// docs/plans/phase-2-vault-tiering-refactor.md), and the session-cached
// VaultUnlockKey. The only file that touches an encrypted vault blob or the
// unlock-key cache directly -- background/vault/salt.ts still owns
// FixedAppSalt via its own direct browser.storage.local calls, unchanged.
//
// Three independent encrypted surfaces, sharing the generic
// readEncryptedBlob/persistEncryptedBlob helpers below instead of each
// reimplementing "decrypt with schema validation" / "encrypt and persist":
//
//   Index (if_vault_index_v1)          -- RootIdentity + per-origin metadata
//   Personal data (if_vault_personal_data_v1) -- unchanged PersonalData shape, own key
//   Site payload (if_vault_site_<payloadStorageKey>_v1), one per origin -- real credential/alias values
//
// Each tier gets its own serializing queue (createSerialQueue()) so an
// unrelated site's write never blocks on this site's write, or on an
// index/personal-data write -- one shared queue for the whole vault would
// serialize completely independent operations for no real reason. This
// module previously stored everything as one whole encrypted blob (M3);
// that API (readVaultData/updateVaultData/initializeVaultData/
// VaultDataSchema) was migrated off by the vault tiering refactor's Steps
// 4-6 and deleted here in Step 7 once nothing referenced it anymore.
//
// getCachedUnlockKey/setCachedUnlockKey cache the vault data key's raw BITS in
// browser.storage.session, never a CryptoKey object -- confirmed empirically
// this session that a CryptoKey's properties are WebIDL prototype accessors,
// not own-enumerable data, so storage's JSON-based serialization silently
// degrades one to `{}`. A fresh non-extractable CryptoKey is minted via
// generateAesGcmKeyFromBits on every read instead (see ADR-012's correction).

import { browser } from 'wxt/browser';
import { z } from 'zod';
import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import type { UndoAction } from '../../shared/messages';
import {
  Argon2ParamsSchema,
  type Conflict,
  ConflictSchema,
  type PersonalData,
  PersonalDataSchema,
  type SitePayload,
  SitePayloadSchema,
  type VaultIndex,
  VaultIndexSchema,
} from '../../shared/vault-schema';
import { UNLOCK_KEY_STORAGE_KEY } from '../../shared/vaultLock';
import { decryptBlob, encryptBlob, generateAesGcmKeyFromBits } from './crypto';
import type { VaultSnapshot } from './merge';
import { createSerialQueue } from './serialQueue';

const KEYRING_STORAGE_KEY = 'if_vault_keyring_v2';

export class VaultLockedError extends Error {
  constructor() {
    super('VAULT_LOCKED');
  }
}

export class VaultNotInitializedError extends Error {
  constructor() {
    super('VAULT_NOT_INITIALIZED');
  }
}

export class VaultAlreadyInitializedError extends Error {
  constructor() {
    super('VAULT_ALREADY_INITIALIZED');
  }
}

// An index with no keyring under the current key: written by a version before
// ADR-022 or before the key labels changed. There is no migration.
export class VaultFormatOutdatedError extends Error {
  constructor() {
    super('VAULT_FORMAT_OUTDATED');
  }
}

export class KeyringCorruptedError extends Error {
  constructor() {
    super('VAULT_KEYRING_CORRUPTED');
  }
}

const EncryptedVaultBlobSchema = z.object({
  ivB64: z.string(),
  ciphertextB64: z.string(),
});

export async function getCachedUnlockKey(): Promise<CryptoKey | null> {
  const stored = await browser.storage.session.get(UNLOCK_KEY_STORAGE_KEY);
  const raw = stored[UNLOCK_KEY_STORAGE_KEY];
  if (typeof raw !== 'string') return null;
  try {
    return await generateAesGcmKeyFromBits(base64ToBytes(raw));
  } catch {
    // Malformed cached bits (wrong length, corrupted storage) are treated
    // exactly like no key cached at all -- either way the caller can't use
    // it, and this keeps every caller's error handling to the one
    // VaultLockedError contract instead of leaking a raw WebCrypto exception.
    return null;
  }
}

export async function setCachedUnlockKey(bits: Uint8Array): Promise<void> {
  await browser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: bytesToBase64(bits) });
}

export async function clearCachedUnlockKey(): Promise<void> {
  await browser.storage.session.remove(UNLOCK_KEY_STORAGE_KEY);
}

// ===========================================================================
// Keyring (ADR-022): the data key wrapped once per unlock method. Unencrypted
// metadata, readable before unlock. The passphrase slot is mandatory by schema.

const WrappedKeySchema = z.object({ ivB64: z.string(), ciphertextB64: z.string() });
export type WrappedKey = z.infer<typeof WrappedKeySchema>;

const KeyringSchema = z.object({
  passphrase: WrappedKeySchema.extend({ kdfParams: Argon2ParamsSchema }),
  passkeys: z.array(WrappedKeySchema.extend({ credentialId: z.string() })),
});
export type Keyring = z.infer<typeof KeyringSchema>;

export async function isVaultFormatOutdated(): Promise<boolean> {
  const stored = await browser.storage.local.get([VAULT_INDEX_STORAGE_KEY, KEYRING_STORAGE_KEY]);
  return stored[VAULT_INDEX_STORAGE_KEY] !== undefined && stored[KEYRING_STORAGE_KEY] === undefined;
}

export async function getKeyring(): Promise<Keyring> {
  const stored = await browser.storage.local.get(KEYRING_STORAGE_KEY);
  const raw = stored[KEYRING_STORAGE_KEY];
  if (raw === undefined) {
    throw (await vaultIndexExists())
      ? new VaultFormatOutdatedError()
      : new VaultNotInitializedError();
  }
  const parsed = KeyringSchema.safeParse(raw);
  if (!parsed.success) {
    throw new KeyringCorruptedError();
  }
  return parsed.data;
}

export async function getPasskeyCredentialIds(): Promise<string[]> {
  const stored = await browser.storage.local.get(KEYRING_STORAGE_KEY);
  const parsed = KeyringSchema.safeParse(stored[KEYRING_STORAGE_KEY]);
  return parsed.success ? parsed.data.passkeys.map((passkey) => passkey.credentialId) : [];
}

const keyringQueue = createSerialQueue();

export function updateKeyring(mutator: (draft: Keyring) => Keyring): Promise<void> {
  return keyringQueue(async () => {
    const next = KeyringSchema.parse(mutator(await getKeyring()));
    await browser.storage.local.set({ [KEYRING_STORAGE_KEY]: next });
  });
}

// ===========================================================================
// The three tiers themselves (ADR-015).

const VAULT_INDEX_STORAGE_KEY = 'if_vault_index_v1';
const PERSONAL_DATA_STORAGE_KEY = 'if_vault_personal_data_v1';
const sitePayloadStorageKey = (payloadStorageKey: string): string =>
  `if_vault_site_${payloadStorageKey}_v1`;

async function blobExists(storageKey: string): Promise<boolean> {
  const stored = await browser.storage.local.get(storageKey);
  return stored[storageKey] !== undefined;
}

async function readEncryptedBlob<T>(
  storageKey: string,
  schema: z.ZodType<T>,
  key: CryptoKey,
): Promise<T> {
  const stored = await browser.storage.local.get(storageKey);
  const parsed = EncryptedVaultBlobSchema.safeParse(stored[storageKey]);
  if (!parsed.success) {
    throw new VaultNotInitializedError();
  }
  const iv = base64ToBytes(parsed.data.ivB64);
  const ciphertext = base64ToBytes(parsed.data.ciphertextB64);
  const plaintext = await decryptBlob(key, iv, ciphertext); // rejects with OperationError on a wrong key/corrupted data -- left unwrapped
  return schema.parse(JSON.parse(new TextDecoder().decode(plaintext)));
}

async function encryptJson<T>(data: T, key: CryptoKey) {
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const { iv, ciphertext } = await encryptBlob(key, plaintext);
  return { ivB64: bytesToBase64(iv), ciphertextB64: bytesToBase64(ciphertext) };
}

async function persistEncryptedBlob<T>(storageKey: string, data: T, key: CryptoKey): Promise<void> {
  await browser.storage.local.set({ [storageKey]: await encryptJson(data, key) });
}

// Shared by all three tiers' *WithResult variants below -- generalizes over
// any update-shaped function so "capture a value out of a mutator, throw if
// it was somehow never assigned" lives in exactly one place instead of
// being copy-pasted per tier.
async function withResult<D, T>(
  update: (mutator: (draft: D) => D) => Promise<void>,
  mutator: (draft: D) => { next: D; result: T },
): Promise<T> {
  let captured: { result: T } | undefined;
  await update((draft) => {
    const { next, result } = mutator(draft);
    captured = { result };
    return next;
  });
  if (!captured) {
    // Unreachable in practice -- the mutator above always assigns captured
    // before its own return.
    throw new Error('withResult: mutator did not assign a result');
  }
  return captured.result;
}

// --- Tier 1: Index ---

const indexQueue = createSerialQueue();

export async function vaultIndexExists(): Promise<boolean> {
  return blobExists(VAULT_INDEX_STORAGE_KEY);
}

// Explicit key, no lock check -- this runs during the FIRST-EVER write,
// before any key is cached. Kept separate from updateVaultIndex rather than
// folded in: updateVaultIndex's mutator contract requires a full,
// already-valid VaultIndex as input, but RootIdentitySchema.rootSecretB64
// is non-optional, so there is no valid placeholder "draft" a first-ever
// call could hand a mutator. Treating "no index yet" and "index exists but
// locked" as the same code path risks those two states someday being
// conflated -- a real vault silently reinitialized under some future
// refactor. Two named, differently-erroring functions is the safer
// structural choice.
export function initializeVaultIndex(
  index: VaultIndex,
  key: CryptoKey,
  keyring: Keyring,
): Promise<void> {
  return indexQueue(async () => {
    if (await blobExists(VAULT_INDEX_STORAGE_KEY)) {
      throw new VaultAlreadyInitializedError();
    }
    const validated = VaultIndexSchema.parse(index);
    await browser.storage.local.set({
      [VAULT_INDEX_STORAGE_KEY]: await encryptJson(validated, key),
      [KEYRING_STORAGE_KEY]: KeyringSchema.parse(keyring),
    });
  });
}

export function updateVaultIndex(mutator: (draft: VaultIndex) => VaultIndex): Promise<void> {
  return indexQueue(async () => {
    const key = await getCachedUnlockKey();
    if (!key) {
      throw new VaultLockedError();
    }
    const current = await readEncryptedBlob(VAULT_INDEX_STORAGE_KEY, VaultIndexSchema, key);
    const next = VaultIndexSchema.parse(mutator(current));
    await persistEncryptedBlob(VAULT_INDEX_STORAGE_KEY, next, key);
  });
}

export function updateVaultIndexWithResult<T>(
  mutator: (draft: VaultIndex) => { next: VaultIndex; result: T },
): Promise<T> {
  return withResult(updateVaultIndex, mutator);
}

export async function readVaultIndex(): Promise<VaultIndex> {
  const key = await getCachedUnlockKey();
  if (!key) {
    throw new VaultLockedError();
  }
  return readEncryptedBlob(VAULT_INDEX_STORAGE_KEY, VaultIndexSchema, key);
}

// Takes an EXPLICIT key rather than the cached one -- unlockVault
// (background/vault/unlock.ts) needs to verify a freshly-derived,
// not-yet-cached key by attempting to decrypt with it BEFORE caching
// anything, so it can't go through readVaultIndex's getCachedUnlockKey()
// gate (there's nothing cached yet at that point in the ceremony).
export async function decryptVaultIndexWithKey(key: CryptoKey): Promise<VaultIndex> {
  return readEncryptedBlob(VAULT_INDEX_STORAGE_KEY, VaultIndexSchema, key);
}

// --- Tier 2: Personal data ---

const personalDataQueue = createSerialQueue();

export function initializePersonalDataBlob(data: PersonalData, key: CryptoKey): Promise<void> {
  return personalDataQueue(async () => {
    if (await blobExists(PERSONAL_DATA_STORAGE_KEY)) {
      throw new VaultAlreadyInitializedError();
    }
    const validated = PersonalDataSchema.parse(data);
    await persistEncryptedBlob(PERSONAL_DATA_STORAGE_KEY, validated, key);
  });
}

export async function readPersonalDataBlob(): Promise<PersonalData> {
  const key = await getCachedUnlockKey();
  if (!key) {
    throw new VaultLockedError();
  }
  return readEncryptedBlob(PERSONAL_DATA_STORAGE_KEY, PersonalDataSchema, key);
}

// --- Differences waiting for the user (ADR-024) ---
// Its own blob: it holds passwords, so it is decrypted only to list or settle.

const CONFLICTS_STORAGE_KEY = 'if_vault_conflicts_v1';
const ConflictsSchema = z.array(ConflictSchema);
const conflictsQueue = createSerialQueue();

export async function readConflicts(): Promise<Conflict[]> {
  const key = await getCachedUnlockKey();
  if (!key) {
    throw new VaultLockedError();
  }
  if (!(await blobExists(CONFLICTS_STORAGE_KEY))) return [];
  return readEncryptedBlob(CONFLICTS_STORAGE_KEY, ConflictsSchema, key);
}

export function initializeConflicts(conflicts: Conflict[], key: CryptoKey): Promise<void> {
  return conflictsQueue(() => persistEncryptedBlob(CONFLICTS_STORAGE_KEY, conflicts, key));
}

export function updateConflicts(mutator: (draft: Conflict[]) => Conflict[]): Promise<void> {
  return conflictsQueue(async () => {
    const current = await readConflicts();
    const next = mutator(current);
    if (next.length === current.length) return;
    const key = await getCachedUnlockKey();
    if (!key) {
      throw new VaultLockedError();
    }
    await persistEncryptedBlob(CONFLICTS_STORAGE_KEY, ConflictsSchema.parse(next), key);
  });
}

// --- The state before the last merge or resolve-all (ADR-028) ---
// One blob, only the latest. It holds everything the vault holds, so it is
// encrypted with the vault key like any other tier and written in the same
// storage.local.set as the change it undoes.

const UNDO_STORAGE_KEY = 'if_vault_undo_v1';
const UndoStateSchema = z.object({
  index: VaultIndexSchema,
  personalData: PersonalDataSchema,
  sitePayloads: z.record(z.string(), SitePayloadSchema),
  conflicts: ConflictsSchema,
  fixedAppSaltB64: z.string(),
  action: z.object({ label: z.string(), at: z.number() }),
});
type UndoState = VaultSnapshot & { action: UndoAction };

export function hasUndoState(): Promise<boolean> {
  return blobExists(UNDO_STORAGE_KEY);
}

export async function readUndoState(): Promise<UndoState | null> {
  const key = await getCachedUnlockKey();
  if (!key) {
    throw new VaultLockedError();
  }
  if (!(await hasUndoState())) return null;
  return readEncryptedBlob(UNDO_STORAGE_KEY, UndoStateSchema, key);
}

function discardUndoState(): Promise<void> {
  return browser.storage.local.remove(UNDO_STORAGE_KEY);
}

export interface VaultWrite {
  index: VaultIndex;
  personalData: PersonalData;
  conflicts: Conflict[];
  sites: { payloadStorageKey: string; payload: SitePayload; siteKey: CryptoKey }[];
  /** What to keep for an undo; null discards the one kept. Absent leaves it alone. */
  undo?: UndoState | null;
}

// Holds every write queue while `build` reads and computes, then writes all of it
// in ONE storage.local.set, which lands whole or not at all. A null `build` writes nothing.
export function replaceVault(build: () => Promise<VaultWrite | null>): Promise<void> {
  return indexQueue(() =>
    personalDataQueue(() =>
      conflictsQueue(async () => {
        const { serviceIdentities } = await readVaultIndex();
        const write = async () => {
          const next = await build();
          if (!next) return;
          const key = await getCachedUnlockKey();
          if (!key) {
            throw new VaultLockedError();
          }
          const blobs: Record<string, unknown> = {
            [VAULT_INDEX_STORAGE_KEY]: await encryptJson(VaultIndexSchema.parse(next.index), key),
            [PERSONAL_DATA_STORAGE_KEY]: await encryptJson(
              PersonalDataSchema.parse(next.personalData),
              key,
            ),
            [CONFLICTS_STORAGE_KEY]: await encryptJson(ConflictsSchema.parse(next.conflicts), key),
          };
          for (const { payloadStorageKey, payload, siteKey } of next.sites) {
            blobs[sitePayloadStorageKey(payloadStorageKey)] = await encryptJson(
              SitePayloadSchema.parse(payload),
              siteKey,
            );
          }
          if (next.undo) {
            blobs[UNDO_STORAGE_KEY] = await encryptJson(UndoStateSchema.parse(next.undo), key);
          }
          await browser.storage.local.set(blobs);
          const kept = new Set(next.sites.map((site) => site.payloadStorageKey));
          const gone = Object.values(serviceIdentities)
            .filter((meta) => !kept.has(meta.payloadStorageKey))
            .map((meta) => sitePayloadStorageKey(meta.payloadStorageKey));
          if (next.undo === null) gone.push(UNDO_STORAGE_KEY);
          if (gone.length > 0) await browser.storage.local.remove(gone);
        };
        await Object.values(serviceIdentities).reduce<() => Promise<void>>(
          (inner, meta) => () => getSitePayloadQueue(meta.payloadStorageKey)(inner),
          write,
        )();
      }),
    ),
  );
}

// --- A value and its change time, together (ADR-024) ---

export interface SiteBlob {
  payloadStorageKey: string;
  siteKey: CryptoKey;
}

export interface Tiers {
  index: VaultIndex;
  personalData: PersonalData;
  conflicts: Conflict[];
  /** Null when no site was asked for. */
  site: SitePayload | null;
}

export interface TiersWrite extends Partial<Tiers> {
  /** The change removes data: the state kept for an undo goes first (ADR-028). */
  discardUndo?: boolean;
}

// Holds the queues in replaceVault's order and writes what `change` returns in ONE
// storage.local.set, so no import runs, and no worker stops, between a value and
// its stamp. A discarded undo state is removed before that write, under the same
// queues: a stop in between leaves the data in place, never deleted and undoable.
export function updateTiers(
  site: SiteBlob | null,
  change: (tiers: Tiers) => TiersWrite,
): Promise<void> {
  const write = async () => {
    const key = await getCachedUnlockKey();
    if (!key) {
      throw new VaultLockedError();
    }
    const next = change({
      index: await readVaultIndex(),
      personalData: await readPersonalDataBlob(),
      conflicts: await readConflicts(),
      site: site ? await readSitePayload(site.payloadStorageKey, site.siteKey) : null,
    });
    const blobs: Record<string, unknown> = {};
    if (next.index) {
      blobs[VAULT_INDEX_STORAGE_KEY] = await encryptJson(VaultIndexSchema.parse(next.index), key);
    }
    if (next.personalData) {
      const data = PersonalDataSchema.parse(next.personalData);
      blobs[PERSONAL_DATA_STORAGE_KEY] = await encryptJson(data, key);
    }
    if (next.conflicts) {
      const conflicts = ConflictsSchema.parse(next.conflicts);
      blobs[CONFLICTS_STORAGE_KEY] = await encryptJson(conflicts, key);
    }
    if (site && next.site) {
      blobs[sitePayloadStorageKey(site.payloadStorageKey)] = await encryptJson(
        SitePayloadSchema.parse(next.site),
        site.siteKey,
      );
    }
    if (next.discardUndo) await discardUndoState();
    if (Object.keys(blobs).length > 0) await browser.storage.local.set(blobs);
  };
  return indexQueue(() =>
    personalDataQueue(() =>
      conflictsQueue(() => (site ? getSitePayloadQueue(site.payloadStorageKey)(write) : write())),
    ),
  );
}

// --- Tier 3: Site payload ---
//
// Unlike the index/personal-data tiers above, a site payload is NEVER
// encrypted with the cached VaultUnlockKey directly -- it's encrypted with
// a key derived on demand from RootSecret + origin
// (background/vault/siteKey.ts's deriveSitePayloadKey), which the CALLER
// must derive and pass in explicitly (this module has no way to obtain
// RootSecret itself without first reading the index, and doing that here
// would couple this generic storage layer to identity-specific lookup
// logic that belongs in background/identity/storage.ts and
// background/vault/credentials/storage.ts). updateSitePayload/
// readSitePayload below still independently check getCachedUnlockKey() as
// a defense-in-depth VaultLockedError guard -- structurally, a caller can
// only have obtained a valid siteKey by having already unlocked the vault
// to read the index first, but this makes that invariant explicit rather
// than assumed. initializeSitePayload deliberately does NOT have this
// guard -- see its own comment for why (setup.ts's restore/create bootstrap
// calls it before the vault is nominally "unlocked" at all).
//
// One serializing queue PER payloadStorageKey, created on demand -- a
// single shared queue here would serialize completely unrelated sites'
// writes against each other for no reason (unlike the index/personal-data
// tiers above, where there is only ever one instance to serialize).
const sitePayloadQueues = new Map<string, ReturnType<typeof createSerialQueue>>();

function getSitePayloadQueue(payloadStorageKey: string): ReturnType<typeof createSerialQueue> {
  let queue = sitePayloadQueues.get(payloadStorageKey);
  if (!queue) {
    queue = createSerialQueue();
    sitePayloadQueues.set(payloadStorageKey, queue);
  }
  return queue;
}

// No getCachedUnlockKey() guard here, unlike updateSitePayload/
// readSitePayload below -- a real bug found while implementing restore
// (vault tiering refactor Step 7): setup.ts's writeNewVault calls this
// DURING first-ever vault bootstrap, before setCachedUnlockKey ever runs
// (that's deliberately the LAST step of that sequence), so a lock check
// here would reject a completely legitimate restore/create with a false
// VaultLockedError. The check was never load-bearing for this function
// specifically -- its own VaultAlreadyInitializedError guard is what
// actually protects it, and identity/storage.ts's createServiceIdentity
// (the OTHER caller, mid-session) can only reach this point after already
// proving the vault is unlocked via its own prior readVaultIndex call.
export function initializeSitePayload(
  payloadStorageKey: string,
  data: SitePayload,
  siteKey: CryptoKey,
): Promise<void> {
  return getSitePayloadQueue(payloadStorageKey)(async () => {
    const storageKey = sitePayloadStorageKey(payloadStorageKey);
    if (await blobExists(storageKey)) {
      throw new VaultAlreadyInitializedError();
    }
    const validated = SitePayloadSchema.parse(data);
    await persistEncryptedBlob(storageKey, validated, siteKey);
  });
}

export function updateSitePayload(
  payloadStorageKey: string,
  siteKey: CryptoKey,
  mutator: (draft: SitePayload) => SitePayload,
): Promise<void> {
  return getSitePayloadQueue(payloadStorageKey)(async () => {
    const unlockKey = await getCachedUnlockKey();
    if (!unlockKey) {
      throw new VaultLockedError();
    }
    const storageKey = sitePayloadStorageKey(payloadStorageKey);
    const current = await readEncryptedBlob(storageKey, SitePayloadSchema, siteKey);
    const next = SitePayloadSchema.parse(mutator(current));
    await persistEncryptedBlob(storageKey, next, siteKey);
  });
}

export function updateSitePayloadWithResult<T>(
  payloadStorageKey: string,
  siteKey: CryptoKey,
  mutator: (draft: SitePayload) => { next: SitePayload; result: T },
): Promise<T> {
  return withResult((m) => updateSitePayload(payloadStorageKey, siteKey, m), mutator);
}

export async function readSitePayload(
  payloadStorageKey: string,
  siteKey: CryptoKey,
): Promise<SitePayload> {
  const unlockKey = await getCachedUnlockKey();
  if (!unlockKey) {
    throw new VaultLockedError();
  }
  return readEncryptedBlob(sitePayloadStorageKey(payloadStorageKey), SitePayloadSchema, siteKey);
}
