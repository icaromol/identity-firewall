import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { UNLOCK_KEY_STORAGE_KEY } from '../../../shared/vaultLock';
import { useAllSitesLedgerStore } from '../../../stores/allSitesLedger.store';

describe('useAllSitesLedgerStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  it('loads entries across every origin on success', async () => {
    const entries = [
      {
        origin: 'https://a.example',
        at: 1000,
        requestedFields: ['email'],
        disclosedFields: { email: 'real' },
        deniedFields: [],
        authorizationMethod: null,
      },
      {
        origin: 'https://b.example',
        at: 2000,
        requestedFields: ['phone'],
        disclosedFields: {},
        deniedFields: ['phone'],
        authorizationMethod: null,
      },
    ];
    const submissions = [{ origin: 'https://a.example', at: 3000, fields: [] }];
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { entries, submissions },
    } as never);

    const store = useAllSitesLedgerStore();
    await store.fetchLedger();

    expect(store.status).toBe('loaded');
    expect(store.entries).toEqual(entries);
    expect(store.submissions).toEqual(submissions);
  });

  it('asks for ledger and history in a single message, so both come from one read', async () => {
    const sendMessageSpy = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValue({ ok: true, data: { entries: [], submissions: [] } } as never);

    const store = useAllSitesLedgerStore();
    await store.fetchLedger();

    expect(sendMessageSpy.mock.calls).toEqual([[{ type: 'GET_ALL_EXPOSURE' }]]);
  });

  it('sets status to error on a handler-level failure', async () => {
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: false,
      error: 'boom',
    } as never);

    const store = useAllSitesLedgerStore();
    await store.fetchLedger();

    expect(store.status).toBe('error');
    expect(store.error).toBe('boom');
  });

  const reply = {
    ok: true,
    data: {
      entries: [{ origin: 'https://a.example', at: 1 }],
      submissions: [{ origin: 'https://a.example', at: 2, fields: [] }],
    },
  };

  const lock = async () => {
    await fakeBrowser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: 'key' });
    await fakeBrowser.storage.session.remove(UNLOCK_KEY_STORAGE_KEY);
  };

  it('drops what it holds when the vault locks', async () => {
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(reply as never);
    const store = useAllSitesLedgerStore();
    await store.fetchLedger();
    await store.fetchLedger();

    await lock();

    expect(store.entries).toEqual([]);
    expect(store.submissions).toEqual([]);
    expect(store.status).toBe('error');
    expect(store.error).toBe('VAULT_LOCKED');
    // One subscription however many fetches.
    expect(store.generation).toBe(1);
  });

  it('discards a reply that was still in flight when the vault locked', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }) as never,
    );
    const store = useAllSitesLedgerStore();
    const fetching = store.fetchLedger();

    await lock();
    answer(reply);
    await fetching;

    expect(store.entries).toEqual([]);
    expect(store.submissions).toEqual([]);
    expect(store.error).toBe('VAULT_LOCKED');
  });

  it('reports each overlapping delete by its own outcome', async () => {
    const answers: ((value: unknown) => void)[] = [];
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation(((message: { type: string }) =>
      message.type === 'GET_ALL_EXPOSURE'
        ? Promise.resolve(reply)
        : new Promise((resolve) => {
            answers.push(resolve);
          })) as never);
    const store = useAllSitesLedgerStore();

    const failing = store.deleteRecords('https://a.example');
    const succeeding = store.deleteRecords('https://b.example');
    answers[0]?.({ ok: false, error: 'boom' });
    answers[1]?.({ ok: true });

    expect(await failing).toBe(false);
    expect(await succeeding).toBe(true);
  });
});
