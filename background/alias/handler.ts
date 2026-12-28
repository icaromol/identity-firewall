// Extension pages only: a content script never connects, lists or disables.

import { type Browser, browser } from 'wxt/browser';
import {
  CONNECTABLE_PROVIDERS,
  type ConnectableProvider,
  isConnectable,
  providerPermission,
} from '../../shared/aliasProviders';
import type {
  AliasConnectMessage,
  AliasDisconnectMessage,
  AliasStatus,
  AliasStatusMessage,
  DisableAliasMessage,
  GetAliasesMessage,
  SiteAlias,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { AliasProviderConfig } from '../../shared/vault-schema';
import { assertExtensionPage } from '../extensionPageGuard';
import { createSerialQueue } from '../vault/serialQueue';
import { itemKey, stamp } from '../vault/stamps';
import { readVaultIndex, updateTiers } from '../vault/storage';
import { conflictsWithout } from '../vault/writes';
import { getProvider } from './provider';
import { disableSiteAlias, listAliases } from './storage';

interface Context {
  sender: Browser.runtime.MessageSender;
}

// Bumped by every disconnect, so a connect still waiting on the provider does
// not write the key back.
let disconnects = 0;

// The stored choice and the host permissions change together, one at a time.
const enqueue = createSerialQueue();

// One provider at a time: no host stays allowed for a provider that is not the
// connected one. Only a granted origin is removed: Chrome refuses to remove a
// host the content scripts match, even one never granted. The Firefox data
// permissions are shared, so they stay while a provider is kept.
async function removePermissions(except?: ConnectableProvider): Promise<void> {
  for (const name of CONNECTABLE_PROVIDERS) {
    if (name === except) continue;
    const permission = providerPermission(name);
    if (await browser.permissions.contains({ origins: permission.origins })) {
      await browser.permissions.remove(except ? { origins: permission.origins } : permission);
    }
  }
}

export async function aliasStatus(config: AliasProviderConfig): Promise<AliasStatus> {
  const { provider } = config;
  if (
    isConnectable(provider) &&
    (await browser.permissions.contains(providerPermission(provider)))
  ) {
    return { connected: true, provider, plan: config.plan ?? null, domain: config.domain ?? null };
  }
  return { connected: false, provider: null, plan: null, domain: null };
}

export async function handleAliasStatus(
  _message: AliasStatusMessage,
  ctx: Context,
): Promise<AliasStatus> {
  assertExtensionPage(ctx.sender);
  return aliasStatus((await readVaultIndex()).aliasProviderConfig);
}

export async function handleAliasConnect(
  message: AliasConnectMessage,
  ctx: Context,
): Promise<AliasStatus> {
  assertExtensionPage(ctx.sender);
  const started = disconnects;
  // Throws on a locked vault before the key is sent anywhere.
  await readVaultIndex();
  const { provider, apiKey } = message.payload;
  const config: AliasProviderConfig = {
    provider,
    apiKey,
    ...(await getProvider(provider).checkAccount(apiKey)),
  };
  return enqueue(async () => {
    // A connect queued before this one may have given up this permission.
    const allowed = await browser.permissions.contains(providerPermission(provider));
    await updateTiers(null, ({ index, conflicts }) => {
      if (disconnects !== started) {
        throw new Error('The provider was disconnected while connecting.');
      }
      if (!allowed) {
        const { label } = getProvider(provider);
        throw new Error(`Access to ${label} is not allowed. Connect ${label} again.`);
      }
      const previous = index.aliasProviderConfig;
      const switched = previous.provider !== provider;
      const replaced = switched || previous.apiKey !== apiKey;
      const next = stamp({ ...index, aliasProviderConfig: config }, itemKey.aliasProvider(), {
        replaced,
      });
      if (!switched) return { index: next };
      // The other service's key must not stay in a difference or come back by undo.
      return {
        index: next,
        conflicts: conflictsWithout(conflicts, [itemKey.aliasProvider()]),
        discardUndo: true,
      };
    });
    await removePermissions(provider);
    return aliasStatus(config);
  });
}

export async function handleAliasDisconnect(
  _message: AliasDisconnectMessage,
  ctx: Context,
): Promise<AliasStatus> {
  assertExtensionPage(ctx.sender);
  disconnects++;
  const config: AliasProviderConfig = { provider: 'none' };
  return enqueue(async () => {
    await updateTiers(null, ({ index, conflicts }) => ({
      index: stamp({ ...index, aliasProviderConfig: config }, itemKey.aliasProvider(), {
        deleted: true,
      }),
      conflicts: conflictsWithout(conflicts, [itemKey.aliasProvider()]),
      discardUndo: true,
    }));
    await removePermissions();
    return aliasStatus(config);
  });
}

export async function handleGetAliases(
  _message: GetAliasesMessage,
  ctx: Context,
): Promise<SiteAlias[]> {
  assertExtensionPage(ctx.sender);
  return listAliases();
}

export async function handleDisableAlias(
  message: DisableAliasMessage,
  ctx: Context,
): Promise<void> {
  assertExtensionPage(ctx.sender);
  await disableSiteAlias(normalizeOrigin(message.payload.origin));
}
