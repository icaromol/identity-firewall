// The addy.io connection and the Dashboard's list of aliases. The API key is
// only passed through: it is never kept in this store.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { addyPermission } from '../shared/addy';
import type { AddyStatus, ExtensionMessage, MessageResponse, SiteAlias } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

async function send<T>(message: ExtensionMessage): Promise<T> {
  const response: MessageResponse<T> = await browser.runtime.sendMessage(message);
  if (!response.ok) throw new Error(response.error);
  return response.data;
}

let stopWatchingLock: (() => void) | undefined;
// Bumped on every lock: an answer requested before it is not put back.
let locks = 0;

export const useAliasStore = defineStore('alias', {
  state: () => ({
    status: null as AddyStatus | null,
    aliases: [] as SiteAlias[],
    permitted: false,
    busy: false,
    error: null as string | null,
  }),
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

    fetchStatus(): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AddyStatus>({ type: 'ADDY_STATUS' });
        if (!locked()) this.status = status;
      });
    },

    async checkPermission(): Promise<void> {
      this.permitted = await browser.permissions.contains(addyPermission());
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
      this.permitted = await browser.permissions.request(addyPermission());
      if (!this.permitted) {
        this.error =
          'Access to app.addy.io was not granted. The extension cannot reach your addy.io account without it. Press Authorise to try again.';
      }
      return this.permitted;
    },

    connect(apiKey: string): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AddyStatus>({
          type: 'ADDY_CONNECT',
          payload: { apiKey: apiKey.trim() },
        });
        if (!locked()) this.status = status;
      });
    },

    disconnect(): Promise<boolean> {
      return this.run(async (locked) => {
        const status = await send<AddyStatus>({ type: 'ADDY_DISCONNECT' });
        if (!locked()) this.status = status;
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
