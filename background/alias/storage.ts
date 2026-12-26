// One e-mail alias per site, kept in that site's encrypted payload (ADR-015);
// the addy.io connection sits in the encrypted vault index (ADR-023).

import { base64ToBytes } from '../../shared/bytes';
import type { SiteAlias } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import type { AliasRecord, VaultIndex } from '../../shared/vault-schema';
import { createServiceIdentity } from '../identity/storage';
import { createSerialQueue } from '../vault/serialQueue';
import { deriveSitePayloadKey } from '../vault/siteKey';
import {
  readSitePayload,
  readVaultIndex,
  updateSitePayload,
  updateVaultIndex,
} from '../vault/storage';
import { createAlias, deactivateAlias, findAlias, getAlias } from './addy';

// Every create/disable goes through one queue: a second click waits for the
// first and finds its alias.
const enqueue = createSerialQueue();

async function openSite(index: VaultIndex, origin: CanonicalOrigin) {
  const meta = index.serviceIdentities[origin];
  if (!meta) return null;
  const rootSecret = base64ToBytes(index.rootIdentity.rootSecretB64);
  return { meta, siteKey: await deriveSitePayloadKey(rootSecret, origin) };
}

async function readAlias(index: VaultIndex, origin: CanonicalOrigin): Promise<AliasRecord | null> {
  if (!index.serviceIdentities[origin]?.aliasCount) return null;
  const site = await openSite(index, origin);
  if (!site) return null;
  const { aliases } = await readSitePayload(site.meta.payloadStorageKey, site.siteKey);
  return aliases.find((alias) => alias.field === 'email') ?? null;
}

async function writeAlias(origin: CanonicalOrigin, record: AliasRecord): Promise<void> {
  const site = await openSite(await readVaultIndex(), origin);
  if (!site) throw new Error(`No identity for ${origin}`);
  await updateSitePayload(site.meta.payloadStorageKey, site.siteKey, (draft) => ({
    ...draft,
    aliases: [...draft.aliases.filter((alias) => alias.field !== record.field), record],
  }));
  await updateVaultIndex((draft) => {
    const meta = draft.serviceIdentities[origin];
    if (!meta) return draft;
    return {
      ...draft,
      serviceIdentities: { ...draft.serviceIdentities, [origin]: { ...meta, aliasCount: 1 } },
    };
  });
}

function requireAccount(index: VaultIndex): { apiKey: string; domain: string } {
  const { provider, apiKey, domain } = index.aliasProviderConfig;
  if (provider !== 'addy' || !apiKey || !domain) {
    throw new Error('Connect your addy.io account to use an alias.');
  }
  return { apiKey, domain };
}

// The alias this site can be filled with right now, without any network call.
export async function findSiteAlias(origin: CanonicalOrigin): Promise<string | null> {
  const record = await readAlias(await readVaultIndex(), origin);
  return record?.active ? record.value : null;
}

// Creates at addy.io: call it only for a fill the user clicked.
export function getOrCreateSiteAlias(origin: CanonicalOrigin): Promise<string> {
  return enqueue(async () => {
    const index = await readVaultIndex();
    const record = await readAlias(index, origin);
    if (record?.active) return record.value;

    const { apiKey, domain } = requireAccount(index);
    if (record?.providerAliasId) {
      const remote = await getAlias(apiKey, record.providerAliasId);
      if (!remote.active) {
        throw new Error('The alias for this site is disabled. Enable it on addy.io to use it.');
      }
      await writeAlias(origin, { ...record, active: true });
      return record.value;
    }

    // Before the request, so that saving the answer has nothing left to set up.
    await createServiceIdentity(origin);
    const note = `Identity Firewall: ${origin}`;
    const alias = (await findAlias(apiKey, note)) ?? (await createAlias(apiKey, domain, note));
    await writeAlias(origin, {
      provider: 'addy',
      providerAliasId: alias.id,
      field: 'email',
      value: alias.email,
      note,
      createdAt: Date.now(),
      active: true,
    });
    return alias.email;
  });
}

export async function listAliases(): Promise<SiteAlias[]> {
  const index = await readVaultIndex();
  const origins = Object.keys(index.serviceIdentities).sort() as CanonicalOrigin[];
  const perSite = await Promise.all(
    origins.map(async (origin) => {
      const record = await readAlias(index, origin);
      return record ? [{ origin, email: record.value, active: record.active }] : [];
    }),
  );
  return perSite.flat();
}

export function disableSiteAlias(origin: CanonicalOrigin): Promise<void> {
  return enqueue(async () => {
    const index = await readVaultIndex();
    const record = await readAlias(index, origin);
    if (!record?.providerAliasId) throw new Error(`No alias for ${origin}`);
    await deactivateAlias(requireAccount(index).apiKey, record.providerAliasId);
    await writeAlias(origin, { ...record, active: false });
  });
}
