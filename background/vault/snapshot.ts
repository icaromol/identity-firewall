// The whole decrypted vault as one value, read for export and rewritten in one
// piece by an import or a resolution (ADR-024).

import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import { normalizeOrigin } from '../../shared/origin';
import type { VaultSnapshot } from './merge';
import { getOrCreateFixedAppSalt } from './salt';
import { deriveSitePayloadKey } from './siteKey';
import {
  readConflicts,
  readPersonalDataBlob,
  readSitePayload,
  readVaultIndex,
  replaceVault,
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

/** Read, change and write back with every other vault write held off. */
export function transformVault(
  change: (snapshot: VaultSnapshot) => Promise<VaultSnapshot>,
): Promise<void> {
  return replaceVault(async () => {
    const next = await change(await readSnapshot());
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
  });
}
