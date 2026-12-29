// One e-mail alias per site, kept in that site's encrypted payload (ADR-015);
// the provider connection sits in the encrypted vault index (ADR-023).

import { providerLabel } from '../../shared/aliasProviders';
import { base64ToBytes } from '../../shared/bytes';
import type { SiteAlias } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import type { AliasRecord, SitePayload, VaultIndex } from '../../shared/vault-schema';
import { createServiceIdentity } from '../identity/storage';
import { createSerialQueue } from '../vault/serialQueue';
import { deriveSitePayloadKey } from '../vault/siteKey';
import { itemKey, stamp } from '../vault/stamps';
import { readSitePayload, readVaultIndex, updateTiers } from '../vault/storage';
import { rememberNewAlias } from './newAliases';
import { type Account, type AliasProvider, connectPrompt, getProvider } from './provider';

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
  const site = await openSite(index, origin);
  if (!site) return null;
  const { aliases } = await readSitePayload(site.meta.payloadStorageKey, site.siteKey);
  return aliases.find((alias) => alias.field === 'email') ?? null;
}

async function writeAlias(
  origin: CanonicalOrigin,
  record: AliasRecord,
  // A disabled alias must not come back through an undo (ADR-028).
  { discardUndo = false } = {},
): Promise<void> {
  const site = await openSite(await readVaultIndex(), origin);
  if (!site) throw new Error(`No identity for ${origin}`);
  const blob = { payloadStorageKey: site.meta.payloadStorageKey, siteKey: site.siteKey };
  await updateTiers(blob, ({ index, site: payload }) => {
    const { aliases, ...rest } = payload as SitePayload;
    const previous = aliases.find((alias) => alias.field === record.field);
    const draft = stamp(index, itemKey.alias(origin, record.field), {
      replaced: previous !== undefined && previous.value !== record.value,
    });
    const meta = draft.serviceIdentities[origin];
    return {
      discardUndo,
      site: {
        ...rest,
        aliases: [...aliases.filter((alias) => alias.field !== record.field), record],
      },
      index: meta
        ? {
            ...draft,
            serviceIdentities: {
              ...draft.serviceIdentities,
              [origin]: { ...meta, aliasCount: 1 },
            },
          }
        : draft,
    };
  });
}

function requireAccount(index: VaultIndex): { provider: AliasProvider; account: Account } {
  const { provider: name, apiKey, domain } = index.aliasProviderConfig;
  const provider = getProvider(name);
  if (!apiKey) throw new Error(connectPrompt());
  return { provider, account: { apiKey, domain } };
}

// An alias can only be reached through the provider that made it.
function assertMadeBy(provider: AliasProvider, record: AliasRecord): void {
  if (record.provider !== provider.name) {
    throw new Error(
      `The alias for this site was made with ${providerLabel(record.provider)}. Connect it again to use it.`,
    );
  }
}

// Another account may have been connected while a request was in flight.
async function assertSameAccount(connected: ReturnType<typeof requireAccount>): Promise<void> {
  const { provider, apiKey, domain } = (await readVaultIndex()).aliasProviderConfig;
  const { account } = connected;
  if (
    provider !== connected.provider.name ||
    apiKey !== account.apiKey ||
    domain !== account.domain
  ) {
    throw new Error(
      `The ${connected.provider.label} account changed while creating the alias. Try again.`,
    );
  }
}

// The alias this site can be filled with right now, without any network call.
export async function findSiteAlias(origin: CanonicalOrigin): Promise<string | null> {
  const record = await readAlias(await readVaultIndex(), origin);
  return record?.active && !record.pendingDisable ? record.value : null;
}

// Creates at the connected provider: call it only for a fill the user clicked.
export function getOrCreateSiteAlias(origin: CanonicalOrigin): Promise<string> {
  return enqueue(async () => {
    const index = await readVaultIndex();
    const record = await readAlias(index, origin);
    if (record?.active && !record.pendingDisable) return record.value;

    const connected = requireAccount(index);
    const { provider, account } = connected;
    if (record?.providerAliasId) {
      assertMadeBy(provider, record);
      const remote = await provider.getAlias(account, record.providerAliasId);
      if (record.pendingDisable) {
        if (remote.active) {
          throw new Error(
            'Disabling the alias for this site did not finish. Press Disable again on the Dashboard.',
          );
        }
        const off = { ...record, active: false, pendingDisable: undefined };
        await writeAlias(origin, off, { discardUndo: true });
      }
      if (!remote.active) {
        throw new Error(
          `The alias for this site is disabled. Enable it on ${provider.label} to use it.`,
        );
      }
      await writeAlias(origin, { ...record, active: true });
      return record.value;
    }

    // Before the request, so that saving the answer has nothing left to set up.
    await createServiceIdentity(origin);
    const note = `Identity Firewall: ${origin}`;
    let alias = await provider.findAlias(account, note);
    if (!alias) {
      await assertSameAccount(connected);
      alias = await provider.createAlias(account, note);
      await rememberNewAlias(origin, alias.email);
    }
    await assertSameAccount(connected);
    await writeAlias(origin, {
      provider: provider.name,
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
      return record
        ? [{ origin, email: record.value, active: record.active, provider: record.provider }]
        : [];
    }),
  );
  return perSite.flat();
}

export function disableSiteAlias(origin: CanonicalOrigin): Promise<void> {
  return enqueue(async () => {
    const index = await readVaultIndex();
    const record = await readAlias(index, origin);
    if (!record?.providerAliasId) throw new Error(`No alias for ${origin}`);
    const { provider, account } = requireAccount(index);
    assertMadeBy(provider, record);
    // Saved first: the reply to the DELETE may never arrive.
    await writeAlias(origin, { ...record, pendingDisable: true }, { discardUndo: true });
    await provider.disableAlias(account, record.providerAliasId);
    // Again: an import may have kept a new state while the provider was answering.
    const off = { ...record, active: false, pendingDisable: undefined };
    await writeAlias(origin, off, { discardUndo: true });
  });
}
