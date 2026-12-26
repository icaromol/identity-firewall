// The addy.io connection and the Dashboard's list of aliases. The API key is
// only passed through: it is never kept in this store.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { ADDY_PERMISSION } from '../shared/addy';
import type { AddyStatus, ExtensionMessage, MessageResponse, SiteAlias } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

async function send<T>(message: ExtensionMessage): Promise<T> {
  const response: MessageResponse<T> = await browser.runtime.sendMessage(message);
  if (!response.ok) throw new Error(response.error);
  return response.data;
}

let stopWatchingLock: (() => void) | undefined;

export const useAliasStore = defineStore('alias', {
  state: () => ({
    status: null as AddyStatus | null,
    aliases: [] as SiteAlias[],
    busy: false,
    error: null as string | null,
  }),
  actions: {
    async run(task: () => Promise<void>): Promise<boolean> {
      this.busy = true;
      this.error = null;
      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        this.status = null;
        this.aliases = [];
      });
      try {
        await task();
        return true;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        return false;
      } finally {
        this.busy = false;
      }
    },

    fetchStatus(): Promise<boolean> {
      return this.run(async () => {
        this.status = await send({ type: 'ADDY_STATUS' });
      });
    },

    // Call straight from a click: the browser only shows the permission
    // prompt while the user gesture is still live, so it comes first.
    connect(apiKey: string): Promise<boolean> {
      const permission = browser.permissions.request(ADDY_PERMISSION);
      return this.run(async () => {
        if (!(await permission)) throw new Error('Permission for app.addy.io was not granted.');
        this.status = await send({ type: 'ADDY_CONNECT', payload: { apiKey: apiKey.trim() } });
      });
    },

    disconnect(): Promise<boolean> {
      return this.run(async () => {
        this.status = await send({ type: 'ADDY_DISCONNECT' });
      });
    },

    fetchAliases(): Promise<boolean> {
      return this.run(async () => {
        this.aliases = await send({ type: 'GET_ALIASES' });
      });
    },

    disable(origin: string): Promise<boolean> {
      return this.run(async () => {
        await send({ type: 'DISABLE_ALIAS', payload: { origin } });
        this.aliases = await send({ type: 'GET_ALIASES' });
      });
    },
  },
});
