// The alias provider connection and the Dashboard's list of aliases. The API
// key is only passed through: it is never kept in this store.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import {
  ALIAS_PROVIDER_INFO,
  type ConnectableProvider,
  providerPermission,
} from '../shared/aliasProviders';
import type { AliasStatus, ExtensionMessage, MessageResponse, SiteAlias } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

async function send<T>(message: ExtensionMessage): Promise<T> {
  const response: MessageResponse<T> = await browser.runtime.sendMessage(message);
  if (!response.ok) throw new Error(response.error);
  return response.data;
}

let stopWatchingLock: (() => void) | undefined;
// Bumped on every lock: an answer requested before it is not put back.
let locks = 0;
// Only the latest permission check is applied.
let checks = 0;

export const useAliasStore = defineStore('alias', {
  state: () => ({
    provider: 'addy' as ConnectableProvider,
    status: null as AliasStatus | null,
    aliases: [] as SiteAlias[],
    permitted: false,
    busy: false,
    error: null as string | null,
  }),
  getters: {
    info: (state) => ALIAS_PROVIDER_INFO[state.provider],
  },
  actions: {
    async run(task: (locked: () => boolean) => Promise<void>): Promise<boolean> {
      this.busy = true;
      this.error = null;
      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        locks++;
        this.status = null;
        this.aliases = [];
      });
      const started = locks;
      try {
        await task(() => locks !== started);
        return true;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        return false;
      } finally {
        this.busy = false;
      }
    },

    // The service shown follows the connected one; with none connected it is
    // the user's pick.
    setStatus(status: AliasStatus): void {
      this.status = status;
      if (status.provider) this.provider = status.provider;
    },

    async select(provider: ConnectableProvider): Promise<void> {
      this.provider = provider;
      this.permitted = false;
      this.error = null;
      await this.checkPermission();
    },

    fetchStatus(): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AliasStatus>({ type: 'ALIAS_STATUS' });
        if (locked()) return;
        this.setStatus(status);
        await this.checkPermission();
      });
    },

    async checkPermission(): Promise<void> {
      const check = ++checks;
      const provider = this.provider;
      const permitted = await browser.permissions.contains(providerPermission(provider));
      if (check === checks && provider === this.provider) this.permitted = permitted;
    },

    // The permission may be granted or removed in another page. Returns the
    // unsubscribe function.
    watchPermission(): () => void {
      const check = () => void this.checkPermission();
      browser.permissions.onAdded.addListener(check);
      browser.permissions.onRemoved.addListener(check);
      return () => {
        browser.permissions.onAdded.removeListener(check);
        browser.permissions.onRemoved.removeListener(check);
      };
    },

    // Call straight from a click: the browser only shows the permission
    // prompt while the user gesture is still live, so the origin and, on
    // Firefox, the data collection go in one request.
    async authorise(): Promise<boolean> {
      this.error = null;
      this.permitted = await browser.permissions.request(providerPermission(this.provider));
      if (!this.permitted) {
        const { host, label } = this.info;
        this.error = `Access to ${host} was not granted. The extension cannot reach your ${label} account without it. Press Authorise to try again.`;
      }
      return this.permitted;
    },

    connect(apiKey: string): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AliasStatus>({
          type: 'ALIAS_CONNECT',
          payload: { provider: this.provider, apiKey: apiKey.trim() },
        });
        if (!locked()) this.setStatus(status);
      });
    },

    disconnect(): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AliasStatus>({ type: 'ALIAS_DISCONNECT' });
        if (!locked()) this.setStatus(status);
        await this.checkPermission();
      });
    },

    fetchAliases(): Promise<boolean> {
      return this.run(async (locked) => {
        const aliases = await send<SiteAlias[]>({ type: 'GET_ALIASES' });
        if (!locked()) this.aliases = aliases;
      });
    },

    disable(origin: string): Promise<boolean> {
      return this.run(async (locked) => {
        await send({ type: 'DISABLE_ALIAS', payload: { origin } });
        if (locked()) return;
        const aliases = await send<SiteAlias[]>({ type: 'GET_ALIASES' });
        if (!locked()) this.aliases = aliases;
      });
    },
  },
});
