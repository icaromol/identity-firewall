// Importing the password export of a browser from the Dashboard. The file holds
// every password in plain text, so it is kept only between choosing it and
// importing it, cancelling or locking the vault.

import { defineStore } from 'pinia';
import { browser } from 'wxt/browser';
import { MAX_CSV_BYTES } from '../shared/browserCsv';
import type { BrowserImportSummary, ExtensionMessage, MessageResponse } from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';

let stopWatchingLock: (() => void) | undefined;

const NOT_UTF8 =
  'This file is not UTF-8 text, so its passwords would be damaged. Export it again from the browser and choose the new file without editing it.';
const NO_ROOM =
  "This import does not fit in the extension's storage in this browser. Nothing was saved. Try a file with fewer rows.";

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const useBrowserImportStore = defineStore('browserImport', {
  state: () => ({
    /** What confirming would do; null when there is no preview open. */
    summary: null as BrowserImportSummary | null,
    /** What the last import did; null until one is done. */
    imported: null as BrowserImportSummary | null,
    /** The previewed file's text, until imported or cancelled. */
    csv: null as string | null,
    busy: false,
    /** An import was asked for and has not answered yet. */
    importing: false,
    error: null as string | null,
    /** Bumped on every lock: a reply asked for before it is discarded. */
    generation: 0,
    /** Bumped on every new preview and cancel: an older preview is discarded. */
    latestPreview: 0,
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
      this.latestPreview += 1;
      if (!this.importing) this.busy = false;
      this.clear();
      this.imported = null;
    },

    /** `isCurrent` turns false once a newer preview or a cancel replaces the request. */
    async request(
      message: ExtensionMessage,
      isCurrent: () => boolean = () => true,
    ): Promise<BrowserImportSummary | undefined> {
      const generation = this.generation;
      const wanted = () => generation === this.generation && isCurrent();
      this.error = null;
      this.busy = true;
      try {
        const response: MessageResponse<BrowserImportSummary> =
          await browser.runtime.sendMessage(message);
        if (!wanted()) return;
        if (response.ok) return response.data;
        this.error = /quota/i.test(response.error) ? NO_ROOM : response.error;
      } catch (err) {
        if (wanted()) this.error = messageOf(err);
      } finally {
        if (isCurrent()) this.busy = false;
      }
    },

    /** Ignored while an import is running, so that its result is not replaced. */
    async preview(file: File): Promise<void> {
      if (this.importing) return;
      this.cancel();
      this.watchLock();
      if (file.size > MAX_CSV_BYTES) {
        this.error = 'This file is too large to import.';
        return;
      }
      const id = this.latestPreview;
      const generation = this.generation;
      const isCurrent = () => id === this.latestPreview;
      this.busy = true;
      let bytes: ArrayBuffer | undefined;
      let readError = '';
      try {
        bytes = await file.arrayBuffer();
      } catch (err) {
        readError = messageOf(err);
      }
      if (!isCurrent()) return;
      this.busy = false;
      if (generation !== this.generation) return;
      if (!bytes) {
        this.error = readError;
        return;
      }
      let csv: string;
      try {
        // Strict: a lenient decoder would swap the bytes it cannot read for U+FFFD.
        csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        this.error = NOT_UTF8;
        return;
      }
      const summary = await this.request(
        { type: 'PREVIEW_BROWSER_IMPORT', payload: { csv } },
        isCurrent,
      );
      if (!summary) return;
      this.csv = csv;
      this.summary = summary;
    },

    /** True once imported. */
    async confirm(): Promise<boolean> {
      if (this.csv === null || this.importing) return false;
      this.importing = true;
      try {
        const summary = await this.request({
          type: 'IMPORT_BROWSER_CSV',
          payload: { csv: this.csv },
        });
        if (!summary) return false;
        this.clear();
        this.imported = summary;
        return true;
      } finally {
        this.importing = false;
      }
    },
  },
});
