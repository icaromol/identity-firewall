// Importing a backup into the existing vault, and settling what differed
// (ADR-024). Passwords are held only after the user asks to see one.

import { defineStore } from 'pinia';
import { toRaw } from 'vue';
import { browser } from 'wxt/browser';
import type {
  Divergence,
  DivergenceSecrets,
  ExtensionMessage,
  MergeChange,
  MessageResponse,
  UndoAction,
  VaultBackupBundle,
} from '../shared/messages';
import { onVaultLock } from '../shared/vaultLock';
import { parseAndValidateBundleFile } from './vault.store';

let stopWatchingLock: (() => void) | undefined;

export const useMergeStore = defineStore('merge', {
  state: () => ({
    /** What confirming would change; null when there is no preview open. */
    changes: null as MergeChange[] | null,
    divergences: [] as Divergence[],
    revealed: {} as Record<string, DivergenceSecrets>,
    busy: false,
    error: null as string | null,
    /** The previewed file and its passphrase, until confirmed or cancelled. */
    pending: null as { bundle: VaultBackupBundle; backupPassphrase: string } | null,
    /** What an undo would revert; null when there is nothing to undo. */
    undoAction: null as UndoAction | null,
    /** Bumped on every lock: a reply asked for before it is discarded. */
    generation: 0,
  }),
  actions: {
    watchLock(): void {
      stopWatchingLock?.();
      stopWatchingLock = onVaultLock(() => {
        this.generation += 1;
        this.changes = null;
        this.pending = null;
        this.divergences = [];
        this.revealed = {};
        this.undoAction = null;
      });
    },

    /** The reply's data, or undefined after recording the error. */
    async request<T>(message: ExtensionMessage): Promise<{ data: T } | undefined> {
      const generation = this.generation;
      this.error = null;
      this.busy = true;
      try {
        const response: MessageResponse<T> = await browser.runtime.sendMessage(message);
        if (generation !== this.generation) return;
        if (response.ok) return { data: response.data };
        this.error = response.error;
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
      } finally {
        this.busy = false;
      }
    },

    async preview(file: File, backupPassphrase: string): Promise<void> {
      this.cancel();
      this.watchLock();
      let bundle: VaultBackupBundle;
      try {
        bundle = await parseAndValidateBundleFile(file);
      } catch (err) {
        this.error = err instanceof Error ? err.message : String(err);
        return;
      }
      const payload = { bundle, backupPassphrase };
      const reply = await this.request<MergeChange[]>({ type: 'PREVIEW_BACKUP_IMPORT', payload });
      if (!reply) return;
      this.pending = payload;
      this.changes = reply.data;
    },

    cancel(): void {
      this.changes = null;
      this.pending = null;
      this.error = null;
    },

    /** True once imported. */
    async confirm(): Promise<boolean> {
      if (!this.pending) return false;
      const reply = await this.request({ type: 'IMPORT_BACKUP', payload: toRaw(this.pending) });
      if (!reply) return false;
      this.cancel();
      await this.fetchDivergences();
      await this.fetchUndoAction();
      return true;
    },

    async fetchUndoAction(): Promise<void> {
      this.watchLock();
      const reply = await this.request<UndoAction | null>({ type: 'GET_UNDO_ACTION' });
      if (reply) this.undoAction = reply.data;
    },

    /** True once the state before the last merge is back. */
    async undo(): Promise<boolean> {
      const reply = await this.request({ type: 'UNDO_MERGE' });
      const error = this.error;
      await this.fetchUndoAction();
      await this.fetchDivergences();
      if (error) this.error = error;
      return reply !== undefined;
    },

    async fetchDivergences(): Promise<void> {
      this.watchLock();
      const reply = await this.request<Divergence[]>({ type: 'GET_DIVERGENCES' });
      if (!reply) return;
      this.divergences = reply.data;
      this.revealed = {};
    },

    async reveal(id: string): Promise<void> {
      const reply = await this.request<DivergenceSecrets>({
        type: 'REVEAL_DIVERGENCE',
        payload: { id },
      });
      if (reply) this.revealed[id] = reply.data;
    },

    hide(id: string): void {
      delete this.revealed[id];
    },

    /** True once settled. */
    async resolve(ids: string[], use: 'local' | 'other'): Promise<boolean> {
      const reply = await this.request({ type: 'RESOLVE_DIVERGENCES', payload: { ids, use } });
      const error = this.error;
      await this.fetchDivergences();
      await this.fetchUndoAction();
      if (error) this.error = error;
      return reply !== undefined;
    },
  },
});
