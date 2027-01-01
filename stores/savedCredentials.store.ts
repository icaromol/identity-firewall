// Popup-side Pinia store for Phase 5 M5 -- the saved-credential list and
// fill action. Mirrors firewall.store.ts's active-tab-origin resolution
// (credentials are per-site, like the pending firewall request, not a
// single vault-wide blob the way personalData.store.ts is).

import { defineStore } from 'pinia';
import { toRaw } from 'vue';
import { browser } from 'wxt/browser';
import type {
  FillCredentialMessage,
  GetCredentialMessage,
  MessageResponse,
  PreviewCredentialFillMessage,
} from '../shared/messages';
import type { CredentialRecord, PasswordCredential } from '../shared/vault-schema';
import { resolveActiveTab } from './shared/activeTab';

export interface SavedCredentialsStoreState {
  origin: string | null;
  tabId: number | null;
  credentials: CredentialRecord[];
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  filling: CredentialRecord | null;
  fillError: string | null;
  // What Fill would write on this page; null until known.
  fillLabels: string[] | null;
  // Which of the site's password accounts the popup shows and Fill writes.
  selected: number;
}

export const useSavedCredentialsStore = defineStore('savedCredentials', {
  state: (): SavedCredentialsStoreState => ({
    origin: null,
    tabId: null,
    credentials: [],
    status: 'idle',
    error: null,
    filling: null,
    fillError: null,
    fillLabels: null,
    selected: 0,
  }),
  getters: {
    passwords: (state): PasswordCredential[] =>
      state.credentials.filter((c) => c.kind === 'password'),
    // The selected password account, then the passkey if there is one.
    shown(): CredentialRecord[] {
      const account = this.passwords[this.selected];
      return [
        ...(account ? [account] : []),
        ...this.credentials.filter((c) => c.kind === 'passkey'),
      ];
    },
  },
  actions: {
    async fetchCredentials(): Promise<void> {
      this.status = 'loading';
      this.error = null;

      try {
        const { tabId, origin } = await resolveActiveTab();
        this.tabId = tabId;
        this.origin = origin;

        const message: GetCredentialMessage = {
          type: 'GET_CREDENTIAL',
          payload: { origin: this.origin },
        };
        const response: MessageResponse<CredentialRecord[]> =
          await browser.runtime.sendMessage(message);

        if (response.ok) {
          this.credentials = response.data;
          this.status = 'loaded';
          this.selected = 0;
          await this.fetchFillLabels();
        } else {
          this.error = response.error;
          this.status = 'error';
        }
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },

    // A failure here only costs the preview, never the list itself.
    async fetchFillLabels(): Promise<void> {
      this.fillLabels = null;
      const account = this.passwords[this.selected];
      if (this.origin === null || !account) return;
      try {
        const message: PreviewCredentialFillMessage = {
          type: 'PREVIEW_CREDENTIAL_FILL',
          payload: { origin: this.origin, username: account.username },
        };
        const response: MessageResponse<string[]> = await browser.runtime.sendMessage(message);
        if (response.ok && this.passwords[this.selected] === account) {
          this.fillLabels = response.data;
        }
      } catch {}
    },

    async select(index: number): Promise<void> {
      this.selected = index;
      await this.fetchFillLabels();
    },

    async fill(credential: CredentialRecord): Promise<void> {
      // Guards against an overlapping call the same way confirm()/discard()
      // do (stores/pendingCredential.store.ts) -- without it, a double-click
      // before Vue's next render disables the button could fire two
      // concurrent FILL_CREDENTIAL calls, whose `finally` blocks would then
      // race to clear `filling`/`fillError` (/code-review finding).
      if (this.origin === null || this.tabId === null || this.filling !== null) return;

      this.filling = credential;
      this.fillError = null;

      try {
        const message: FillCredentialMessage = {
          type: 'FILL_CREDENTIAL',
          payload: { origin: this.origin, tabId: this.tabId, credential: toRaw(credential) },
        };
        const response: MessageResponse<{ filled: boolean }> =
          await browser.runtime.sendMessage(message);

        if (response.ok) {
          if (!response.data.filled) {
            this.fillError = 'No login form found on this page to fill.';
          }
        } else {
          this.fillError = response.error;
        }
      } catch (err) {
        this.fillError = err instanceof Error ? err.message : String(err);
      } finally {
        this.filling = null;
      }
    },
  },
});
