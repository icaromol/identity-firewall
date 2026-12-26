import { browser } from 'wxt/browser';

export const UNLOCK_KEY_STORAGE_KEY = 'if_vault_data_key_v2';

// Every lock, whoever asked for it (this page, another one, auto-lock), removes
// the cached key from storage.session. Returns the unsubscribe function.
export function onVaultLock(callback: () => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    const change = changes[UNLOCK_KEY_STORAGE_KEY];
    if (areaName === 'session' && change && change.newValue == null) callback();
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}
