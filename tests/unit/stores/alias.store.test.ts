import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { UNLOCK_KEY_STORAGE_KEY } from '../../../shared/vaultLock';
import { useAliasStore } from '../../../stores/alias.store';

describe('useAliasStore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
    vi.spyOn(fakeBrowser.permissions, 'request').mockImplementation(async () => true);
  });

  const connected = {
    connected: true,
    provider: 'addy',
    plan: 'free',
    domain: 'fulana.anonaddy.me',
  };
  const list = [
    { origin: 'https://a.example', email: 'x@fulana.anonaddy.me', active: true, provider: 'addy' },
  ];
  type Store = ReturnType<typeof useAliasStore>;

  it.each([
    ['fetchStatus', (store: Store) => store.fetchStatus(), [connected]],
    ['fetchAliases', (store: Store) => store.fetchAliases(), [list]],
    ['connect', (store: Store) => store.connect('key'), [connected]],
    ['disconnect', (store: Store) => store.disconnect(), [connected]],
    ['disable', (store: Store) => store.disable('https://a.example'), [undefined, list]],
  ])('does not put back what %s answers after a lock', async (_name, act, replies) => {
    await fakeBrowser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: 'k' });
    let sent = 0;
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async () => {
      const data = replies[sent++];
      // The vault locks while the last answer is on its way.
      if (sent === replies.length) {
        await fakeBrowser.storage.session.remove(UNLOCK_KEY_STORAGE_KEY);
      }
      return { ok: true, data };
    }) as never);
    const store = useAliasStore();

    await act(store);

    expect(sent).toBe(replies.length);
    expect(store.status).toBeNull();
    expect(store.aliases).toEqual([]);
  });
});
