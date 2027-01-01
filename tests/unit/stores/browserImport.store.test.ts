import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { MAX_CSV_BYTES } from '../../../shared/browserCsv';
import type { BrowserImportSummary } from '../../../shared/messages';
import { UNLOCK_KEY_STORAGE_KEY } from '../../../shared/vaultLock';
import { useBrowserImportStore } from '../../../stores/browserImport.store';

const CSV = 'name,url,username,password,note\nsite,https://a.example,ana,secret-pw,\n';

const SUMMARY: BrowserImportSummary = {
  source: 'chromium',
  added: [{ origin: 'https://a.example', username: 'ana' }],
  different: [],
  unchanged: 0,
  skipped: [],
};

const fileOf = (text: string) => new File([text], 'passwords.csv', { type: 'text/csv' });

function reply(answer: unknown) {
  return vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(answer as never);
}

async function lock(): Promise<void> {
  await fakeBrowser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: 'key' });
  await fakeBrowser.storage.session.remove(UNLOCK_KEY_STORAGE_KEY);
}

describe('useBrowserImportStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  it('sends the file text for a preview and keeps it for the import', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();

    await store.preview(fileOf(CSV));

    expect(send).toHaveBeenCalledWith({ type: 'PREVIEW_BROWSER_IMPORT', payload: { csv: CSV } });
    expect(store.summary).toEqual(SUMMARY);
    expect(store.csv).toBe(CSV);
    expect(store.error).toBeNull();
  });

  it('imports the previewed text, then drops it and shows what was done', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();
    await store.preview(fileOf(CSV));

    expect(await store.confirm()).toBe(true);

    expect(send).toHaveBeenLastCalledWith({ type: 'IMPORT_BROWSER_CSV', payload: { csv: CSV } });
    expect(store.csv).toBeNull();
    expect(store.summary).toBeNull();
    expect(store.imported).toEqual(SUMMARY);
  });

  it('refuses a file over the limit without reading it', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const text = vi.fn();
    const big = { size: MAX_CSV_BYTES + 1, text } as unknown as File;
    const store = useBrowserImportStore();

    await store.preview(big);

    expect(text).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(store.error).toBe('This file is too large to import.');
    expect(store.csv).toBeNull();
  });

  it('shows the error of a wrong file and holds nothing', async () => {
    reply({ ok: false, error: 'This file is not a password export from Chrome.' });
    const store = useBrowserImportStore();

    await store.preview(fileOf('a,b\n1,2\n'));

    expect(store.error).toBe('This file is not a password export from Chrome.');
    expect(store.summary).toBeNull();
    expect(store.csv).toBeNull();
    expect(await store.confirm()).toBe(false);
  });

  it('drops the file on cancel', async () => {
    reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();
    await store.preview(fileOf(CSV));

    store.cancel();

    expect(store.csv).toBeNull();
    expect(store.summary).toBeNull();
    expect(await store.confirm()).toBe(false);
  });

  it('keeps the file when the import fails, so it can be tried again', async () => {
    reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();
    await store.preview(fileOf(CSV));
    reply({ ok: false, error: 'VAULT_LOCKED' });

    expect(await store.confirm()).toBe(false);

    expect(store.error).toBe('VAULT_LOCKED');
    expect(store.csv).toBe(CSV);
  });

  it('drops the file and the result when the vault locks', async () => {
    reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();
    await store.preview(fileOf(CSV));
    await store.confirm();
    await store.preview(fileOf(CSV));
    expect(store.csv).toBe(CSV);
    expect(store.imported).toBeNull();
    await store.confirm();
    expect(store.imported).not.toBeNull();
    await store.preview(fileOf(CSV));

    await lock();

    await vi.waitFor(() => expect(store.csv).toBeNull());
    expect(store.summary).toBeNull();
    expect(store.imported).toBeNull();
  });

  it('ignores a reply that arrives after the vault locked', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
      (() =>
        new Promise((resolve) => {
          answer = resolve;
        })) as never,
    );
    const store = useBrowserImportStore();

    const pending = store.preview(fileOf(CSV));
    await vi.waitFor(() => expect(store.busy).toBe(true));
    await lock();
    answer({ ok: true, data: SUMMARY });
    await pending;

    expect(store.summary).toBeNull();
    expect(store.csv).toBeNull();
  });
});
