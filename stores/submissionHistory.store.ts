// Popup-side store for the forms sent to the active tab's site (ADR-021).

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import type { GetSubmissionHistoryMessage, MessageResponse } from '../shared/messages';
import type { SubmissionEntry } from '../shared/vault-schema';
import { resolveActiveTab } from './shared/activeTab';

export const useSubmissionHistoryStore = defineStore('submissionHistory', {
  state: () => ({
    entries: [] as SubmissionEntry[],
    error: null as string | null,
  }),
  actions: {
    async fetchHistory(): Promise<void> {
      this.error = null;
      try {
        const { origin } = await resolveActiveTab();
        const message: GetSubmissionHistoryMessage = {
          type: 'GET_SUBMISSION_HISTORY',
          payload: { origin },
        };
        const response: MessageResponse<SubmissionEntry[]> =
          await browser.runtime.sendMessage(message);
        if (response.ok) this.entries = response.data ?? [];
        else this.error = response.error;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
      }
    },
  },
});
