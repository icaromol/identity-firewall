// The Dashboard's list of saved logins across sites -- never the passwords.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import type {
  DeleteCredentialMessage,
  GetSavedLoginsMessage,
  MessageResponse,
  SavedLogin,
} from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

let stopWatchingLock: (() => void) | undefined;

export const useSavedLoginsStore = defineStore('savedLogins', {
  state: () => ({
    logins: [] as SavedLogin[],
    error: null as string | null,
    /** Bumped on every lock: a reply asked for before it is discarded. */
    generation: 0,
    /** Only the reply to the newest fetch is applied. */
    latestRequest: 0,
  }),
  actions: {
    async fetchLogins(): Promise<void> {
      this.error = null;
      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        this.generation += 1;
        this.logins = [];
      });
      const generation = this.generation;
      this.latestRequest += 1;
      const request = this.latestRequest;
      const message: GetSavedLoginsMessage = { type: 'GET_SAVED_LOGINS' };
      try {
        const response: MessageResponse<SavedLogin[]> = await browser.runtime.sendMessage(message);
        if (generation !== this.generation || request !== this.latestRequest) return;
        if (response.ok) this.logins = response.data;
        else this.error = response.error;
      } catch (err) {
        if (request !== this.latestRequest) return;
        this.error = err instanceof Error ? err.message : String(err);
      }
    },

    /** True once the login is gone. */
    async deleteLogin({ origin, kind, username }: SavedLogin): Promise<boolean> {
      const message: DeleteCredentialMessage = {
        type: 'DELETE_CREDENTIAL',
        payload: { origin, kind, username },
      };
      let error: string | null = null;
      try {
        const response: MessageResponse<undefined> = await browser.runtime.sendMessage(message);
        if (!response.ok) error = response.error;
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      await this.fetchLogins();
      if (error !== null) this.error = error;
      return error === null;
    },
  },
});
