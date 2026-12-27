// Extension pages only: a content script never connects, lists or disables.

import { type Browser, browser } from 'wxt/browser';
import { addyPermission } from '../../shared/addy';
import type {
  AddyConnectMessage,
  AddyDisconnectMessage,
  AddyStatus,
  AddyStatusMessage,
  DisableAliasMessage,
  GetAliasesMessage,
  SiteAlias,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { AliasProviderConfig } from '../../shared/vault-schema';
import { assertExtensionPage } from '../extensionPageGuard';
import { itemKey, stamp } from '../vault/stamps';
import { readVaultIndex, updateTiers, updateVaultIndex } from '../vault/storage';
import { conflictsWithout } from '../vault/writes';
import { getAccount } from './addy';
import { disableSiteAlias, listAliases } from './storage';

interface Context {
  sender: Browser.runtime.MessageSender;
}

// Bumped by every disconnect, so a connect still waiting on addy.io does not
// write the key back.
let disconnects = 0;

export async function addyStatus(config: AliasProviderConfig): Promise<AddyStatus> {
  const connected =
    config.provider === 'addy' && (await browser.permissions.contains(addyPermission()));
  return connected
    ? { connected, plan: config.plan ?? null, domain: config.domain ?? null }
    : { connected, plan: null, domain: null };
}

export async function handleAddyStatus(
  _message: AddyStatusMessage,
  ctx: Context,
): Promise<AddyStatus> {
  assertExtensionPage(ctx.sender);
  return addyStatus((await readVaultIndex()).aliasProviderConfig);
}

export async function handleAddyConnect(
  message: AddyConnectMessage,
  ctx: Context,
): Promise<AddyStatus> {
  assertExtensionPage(ctx.sender);
  const started = disconnects;
  // Throws on a locked vault before the key is sent anywhere.
  await readVaultIndex();
  const { apiKey } = message.payload;
  const config: AliasProviderConfig = {
    provider: 'addy',
    apiKey,
    ...(await getAccount(apiKey)),
  };
  await updateVaultIndex((draft) => {
    if (disconnects !== started) {
      throw new Error('addy.io was disconnected while connecting.');
    }
    const replaced = draft.aliasProviderConfig.apiKey !== config.apiKey;
    return stamp({ ...draft, aliasProviderConfig: config }, itemKey.addy(), { replaced });
  });
  return addyStatus(config);
}

export async function handleAddyDisconnect(
  _message: AddyDisconnectMessage,
  ctx: Context,
): Promise<AddyStatus> {
  assertExtensionPage(ctx.sender);
  disconnects++;
  const config: AliasProviderConfig = { provider: 'none' };
  await updateTiers(null, ({ index, conflicts }) => ({
    index: stamp({ ...index, aliasProviderConfig: config }, itemKey.addy(), { deleted: true }),
    conflicts: conflictsWithout(conflicts, [itemKey.addy()]),
    discardUndo: true,
  }));
  await browser.permissions.remove(addyPermission());
  return addyStatus(config);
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
