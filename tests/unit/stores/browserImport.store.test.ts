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

/** Leaves every message unanswered until the test answers it, in the order sent. */
function deferred() {
  const answers: ((value: unknown) => void)[] = [];
  const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(
    (() =>
      new Promise((resolve) => {
        answers.push(resolve);
      })) as never,
  );
  const sent = (count: number) => vi.waitFor(() => expect(answers).toHaveLength(count));
  const answer = (index: number, value: unknown) => answers[index]?.(value);
  return { send, sent, answer };
}

const OTHER_CSV = CSV.replace('secret-pw', 'other-pw');
const OTHER_SUMMARY: BrowserImportSummary = { ...SUMMARY, unchanged: 1 };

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
    const arrayBuffer = vi.fn();
    const big = { size: MAX_CSV_BYTES + 1, arrayBuffer } as unknown as File;
    const store = useBrowserImportStore();

    await store.preview(big);

    expect(arrayBuffer).not.toHaveBeenCalled();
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

  it('refuses a file that is not UTF-8, without sending or quoting it', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const latin1 = Buffer.from(CSV.replace('secret-pw', 'sen\u00e7a\u00e9'), 'latin1');
    const store = useBrowserImportStore();

    await store.preview(new File([new Uint8Array(latin1)], 'passwords.csv'));

    expect(send).not.toHaveBeenCalled();
    expect(store.error).toMatch(/not UTF-8/);
    expect(store.error).not.toContain('a.example');
    expect(store.csv).toBeNull();
    expect(store.busy).toBe(false);
  });

  it('accepts UTF-8 with a byte order mark and keeps its accents', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const csv = CSV.replace('secret-pw', 'sen\u00e7a\u00e9');
    const store = useBrowserImportStore();

    await store.preview(fileOf(`\ufeff${csv}`));

    expect(send).toHaveBeenCalledWith({ type: 'PREVIEW_BROWSER_IMPORT', payload: { csv } });
    expect(store.summary).toEqual(SUMMARY);
    expect(store.error).toBeNull();
  });

  it('keeps the later file when the earlier preview answers last', async () => {
    const { sent, answer } = deferred();
    const store = useBrowserImportStore();
    const first = store.preview(fileOf(CSV));
    await sent(1);
    const second = store.preview(fileOf(OTHER_CSV));
    await sent(2);

    answer(1, { ok: true, data: OTHER_SUMMARY });
    await second;
    answer(0, { ok: true, data: SUMMARY });
    await first;

    expect(store.csv).toBe(OTHER_CSV);
    expect(store.summary).toEqual(OTHER_SUMMARY);
    expect(store.busy).toBe(false);
  });

  it('stays busy when an earlier preview answers before the later one', async () => {
    const { sent, answer } = deferred();
    const store = useBrowserImportStore();
    const first = store.preview(fileOf(CSV));
    await sent(1);
    const second = store.preview(fileOf(OTHER_CSV));
    await sent(2);

    answer(0, { ok: false, error: 'an old error' });
    await first;

    expect(store.busy).toBe(true);
    expect(store.error).toBeNull();
    expect(store.csv).toBeNull();

    answer(1, { ok: true, data: OTHER_SUMMARY });
    await second;
    expect(store.csv).toBe(OTHER_CSV);
    expect(store.busy).toBe(false);
  });

  it('holds nothing when a cancelled preview answers', async () => {
    const { sent, answer } = deferred();
    const store = useBrowserImportStore();
    const pending = store.preview(fileOf(CSV));
    await sent(1);

    store.cancel();
    answer(0, { ok: true, data: SUMMARY });
    await pending;

    expect(store.csv).toBeNull();
    expect(store.summary).toBeNull();
    expect(store.busy).toBe(false);
  });

  it('sends nothing when cancelled while the file is still being read', async () => {
    const send = reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();

    const pending = store.preview(fileOf(CSV));
    store.cancel();
    await pending;

    expect(send).not.toHaveBeenCalled();
    expect(store.csv).toBeNull();
    expect(store.busy).toBe(false);
  });

  it('keeps the result of a running import when another file is chosen or it is cancelled', async () => {
    const { send, sent, answer } = deferred();
    const store = useBrowserImportStore();
    const preview = store.preview(fileOf(CSV));
    await sent(1);
    answer(0, { ok: true, data: SUMMARY });
    await preview;
    const confirming = store.confirm();
    await sent(2);

    await store.preview(fileOf(OTHER_CSV));
    expect(send).toHaveBeenCalledTimes(2);
    store.cancel();
    expect(store.busy).toBe(true);
    answer(1, { ok: true, data: SUMMARY });

    expect(await confirming).toBe(true);
    expect(store.imported).toEqual(SUMMARY);
    expect(store.busy).toBe(false);
    expect(store.importing).toBe(false);
  });

  it('explains a full storage in words', async () => {
    reply({ ok: true, data: SUMMARY });
    const store = useBrowserImportStore();
    await store.preview(fileOf(CSV));
    reply({ ok: false, error: 'Resource::kQuotaBytes quota exceeded' });

    expect(await store.confirm()).toBe(false);

    expect(store.error).toMatch(/does not fit.*Nothing was saved/);
    expect(store.csv).toBe(CSV);
  });
});
