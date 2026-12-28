// What the extension needs from an alias service. One file per provider next to
// this one; error messages reach the UI and the dev log, so none of them may
// carry the API key or a response body.

import {
  ALIAS_PROVIDER_INFO,
  type ConnectableProvider,
  isConnectable,
  type ProviderInfo,
} from '../../shared/aliasProviders';
import type { AliasProviderName } from '../../shared/vault-schema';
import { addy } from './addy';
import { simpleLogin } from './simpleLogin';

export interface RemoteAlias {
  id: string;
  email: string;
  active: boolean;
}

export interface Account {
  apiKey: string;
  domain?: string;
}

export interface AccountDetails {
  plan: string;
  domain?: string;
}

export interface AliasProvider extends ProviderInfo {
  name: ConnectableProvider;
  /** Called once on connect: proves the key works before it is stored. */
  checkAccount(apiKey: string): Promise<AccountDetails>;
  /** An active alias created for this note earlier, so a retry makes no second one. */
  findAlias(account: Account, note: string): Promise<RemoteAlias | null>;
  createAlias(account: Account, note: string): Promise<RemoteAlias>;
  getAlias(account: Account, id: string): Promise<RemoteAlias>;
  disableAlias(account: Account, id: string): Promise<void>;
}

const PROVIDERS: Record<ConnectableProvider, AliasProvider> = { addy, simplelogin: simpleLogin };

export function getProvider(name: AliasProviderName): AliasProvider {
  if (!isConnectable(name)) throw new Error(connectPrompt());
  return PROVIDERS[name];
}

export function connectPrompt(): string {
  const labels = Object.values(ALIAS_PROVIDER_INFO).map((info) => info.label);
  return `Connect your ${labels.join(' or ')} account to use an alias.`;
}
