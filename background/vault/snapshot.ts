// The whole decrypted vault as one value, read for export and rewritten in one
// piece by an import or a resolution (ADR-024).

import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import type { MergeChange } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import { describeChanges, renameRestored, type VaultSnapshot } from './merge';
import { getOrCreateFixedAppSalt } from './salt';
import { deriveSitePayloadKey } from './siteKey';
import {
  readConflicts,
  readPersonalDataBlob,
  readSitePayload,
  readUndoState,
  readVaultIndex,
  replaceVault,
  type VaultWrite,
} from './storage';

export async function readSnapshot(): Promise<VaultSnapshot> {
  const [index, personalData, conflicts, salt] = await Promise.all([
    readVaultIndex(),
    readPersonalDataBlob(),
    readConflicts(),
    getOrCreateFixedAppSalt(),
  ]);
  const rootSecret = base64ToBytes(index.rootIdentity.rootSecretB64);
  const sites = await Promise.all(
    Object.values(index.serviceIdentities).map(async (meta) => {
      const siteKey = await deriveSitePayloadKey(rootSecret, normalizeOrigin(meta.origin));
      return [meta.origin, await readSitePayload(meta.payloadStorageKey, siteKey)] as const;
    }),
  );
  return {
    index,
    personalData,
    sitePayloads: Object.fromEntries(sites),
    conflicts,
    fixedAppSaltB64: bytesToBase64(salt),
  };
}

async function toWrite(next: VaultSnapshot): Promise<VaultWrite> {
  const rootSecret = base64ToBytes(next.index.rootIdentity.rootSecretB64);
  const serviceIdentities = Object.fromEntries(
    Object.entries(next.index.serviceIdentities).map(([origin, meta]) => [
      origin,
      { ...meta, payloadStorageKey: meta.payloadStorageKey || crypto.randomUUID() },
    ]),
  );
  const sites = await Promise.all(
    Object.entries(serviceIdentities).map(async ([origin, meta]) => {
      const payload = next.sitePayloads[origin];
      if (!payload) throw new Error(`No site payload for "${origin}"`);
      return {
        payloadStorageKey: meta.payloadStorageKey,
        payload,
        siteKey: await deriveSitePayloadKey(rootSecret, normalizeOrigin(origin)),
      };
    }),
  );
  return {
    index: { ...next.index, serviceIdentities },
    personalData: next.personalData,
    conflicts: next.conflicts,
    sites,
  };
}

/** Read, change and write back with every other vault write held off. */
export function transformVault(
  change: (snapshot: VaultSnapshot) => Promise<VaultSnapshot>,
): Promise<void> {
  return replaceVault(async () => toWrite(await change(await readSnapshot())));
}

/**
 * Like transformVault, keeping the state it started from, and the name of what was
 * done, for one undo (ADR-028). A change that alters nothing shown to the user
 * leaves the state already kept. When `discards` says so, none is kept at all.
 * A change that returns the snapshot it was given writes nothing.
 */
export function transformVaultWithUndo(
  change: (snapshot: VaultSnapshot) => Promise<VaultSnapshot>,
  describe: (changes: MergeChange[], before: VaultSnapshot) => string,
  discards?: (before: VaultSnapshot, after: VaultSnapshot) => boolean,
): Promise<void> {
  return replaceVault(async () => {
    const before = await readSnapshot();
    const after = await change(before);
    if (after === before) return null;
    const changes = describeChanges(before, after);
    const write = await toWrite(after);
    if (discards?.(before, after)) return { ...write, undo: null };
    // A difference settled for this device's value only leaves the list.
    if (changes.length === 0 && after.conflicts.length === before.conflicts.length) return write;
    const action = { label: describe(changes, before), at: Date.now() };
    return { ...write, undo: { ...before, action } };
  });
}

/** Puts back the state kept before the last merge, and keeps nothing. */
export function undoLastMerge(): Promise<void> {
  return replaceVault(async () => {
    const kept = await readUndoState();
    if (!kept) throw new Error('There is no merge to undo.');
    const { action: _, ...before } = kept;
    const restored = renameRestored(await readSnapshot(), before, () => crypto.randomUUID());
    return { ...(await toWrite(restored)), undo: null };
  });
}
