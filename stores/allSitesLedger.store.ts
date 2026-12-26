// Options-page-side Pinia store for Phase 6 -- the all-sites "Who knows
// what about me" tab. Deliberately separate from stores/privacyLedger.store.ts
// rather than an extra mode on it: that store's whole shape is built around
// resolveActiveTab()-scoping a single origin, and this page has no active-tab
// concept at all (it's a standalone page, not popup-scoped to whatever tab
// is currently focused). Per-origin grouping/aggregation happens in the
// consuming component (entrypoints/options/App.vue), the same way
// entrypoints/popup/App.vue's own ledgerSummary computed aggregates a single
// origin's entries -- this store just fetches the flat list.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import type {
  DeleteAllRecordsMessage,
  DeleteSiteRecordsMessage,
  GetAllExposureMessage,
  GetAllExposureResponse,
  MessageResponse,
} from '../shared/messages';
import type { PrivacyLedgerEntry, SubmissionEntry } from '../shared/vault-schema';
import { onVaultLock } from '../shared/vaultLock';

export interface AllSitesLedgerStoreState {
  entries: PrivacyLedgerEntry[];
  submissions: SubmissionEntry[];
  status: 'idle' | 'loading' | 'loaded' | 'error';
  error: string | null;
  deleteError: string | null;
  /** Bumped on every lock: a reply asked for before it is discarded. */
  generation: number;
}

let stopWatchingLock: (() => void) | undefined;

export const useAllSitesLedgerStore = defineStore('allSitesLedger', {
  state: (): AllSitesLedgerStoreState => ({
    entries: [],
    submissions: [],
    status: 'idle',
    error: null,
    deleteError: null,
    generation: 0,
  }),
  actions: {
    /** Every site's records when origin is null. True once they are gone. */
    async deleteRecords(origin: string | null): Promise<boolean> {
      let failure: string | null = null;
      const message: DeleteSiteRecordsMessage | DeleteAllRecordsMessage =
        origin === null
          ? { type: 'DELETE_ALL_RECORDS' }
          : { type: 'DELETE_SITE_RECORDS', payload: { origin } };
      try {
        const response: MessageResponse<undefined> = await browser.runtime.sendMessage(message);
        if (!response.ok) failure = response.error;
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
      }
      this.deleteError = failure;
      // Quiet: the view and its filters stay on screen while it reloads.
      await this.fetchLedger(true);
      return failure === null;
    },

    async fetchLedger(quiet = false): Promise<void> {
      if (!quiet) this.status = 'loading';
      this.error = null;

      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        this.generation += 1;
        this.entries = [];
        this.submissions = [];
        this.status = 'error';
        this.error = 'VAULT_LOCKED';
      });
      const generation = this.generation;

      const message: GetAllExposureMessage = { type: 'GET_ALL_EXPOSURE' };

      try {
        const response: MessageResponse<GetAllExposureResponse> =
          await browser.runtime.sendMessage(message);
        if (generation !== this.generation) return;

        if (!response.ok) {
          this.error = response.error;
          this.status = 'error';
          return;
        }
        this.entries = response.data.entries;
        this.submissions = response.data.submissions;
        this.status = 'loaded';
      } catch (err) {
        if (generation !== this.generation) return;
        this.error = err instanceof Error ? err.message : String(err);
        this.status = 'error';
      }
    },
  },
});
