// Importing the password export of a browser from the Dashboard. The file holds
// every password in plain text, so it is kept only between choosing it and
// confirming, cancelling or locking the vault.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { MAX_CSV_BYTES } from '../shared/browserCsv';
import type { BrowserImportSummary, ExtensionMessage, MessageResponse } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

let stopWatchingLock: (() => void) | undefined;

export const useBrowserImportStore = defineStore('browserImport', {
  state: () => ({
    /** What confirming would do; null when there is no preview open. */
    summary: null as BrowserImportSummary | null,
    /** What the last import did; null until one is done. */
    imported: null as BrowserImportSummary | null,
    /** The previewed file's text, until confirmed or cancelled. */
    csv: null as string | null,
    busy: false,
    error: null as string | null,
    /** Bumped on every lock: a reply asked for before it is discarded. */
    generation: 0,
  }),
  actions: {
    watchLock(): void {
      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        this.generation += 1;
        this.clear();
        this.imported = null;
      });
    },

    clear(): void {
      this.summary = null;
      this.csv = null;
      this.error = null;
    },

    cancel(): void {
      this.clear();
      this.imported = null;
    },

    async request(message: ExtensionMessage): Promise<BrowserImportSummary | undefined> {
      const generation = this.generation;
      this.error = null;
      this.busy = true;
      try {
        const response: MessageResponse<BrowserImportSummary> =
          await browser.runtime.sendMessage(message);
        if (generation !== this.generation) return;
        if (response.ok) return response.data;
        this.error = response.error;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
      } finally {
        this.busy = false;
      }
    },

    async preview(file: File): Promise<void> {
      this.cancel();
      this.watchLock();
      if (file.size > MAX_CSV_BYTES) {
        this.error = 'This file is too large to import.';
        return;
      }
      const generation = this.generation;
      let csv: string;
      try {
        csv = await file.text();
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        return;
      }
      if (generation !== this.generation) return;
      const summary = await this.request({ type: 'PREVIEW_BROWSER_IMPORT', payload: { csv } });
      if (!summary) return;
      this.csv = csv;
      this.summary = summary;
    },

    /** True once imported. */
    async confirm(): Promise<boolean> {
      if (this.csv === null) return false;
      const summary = await this.request({
        type: 'IMPORT_BROWSER_CSV',
        payload: { csv: this.csv },
      });
      if (!summary) return false;
      this.clear();
      this.imported = summary;
      return true;
    },
  },
});
