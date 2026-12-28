import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ALIAS_PROVIDER_INFO } from '../../shared/aliasProviders';
import { useAliasStore } from '../../stores/alias.store';

const connected = { connected: true, plan: 'free', domain: 'fulana.anonaddy.me' };

describe('authorising addy.io before the key is pasted', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  it('starts without the permission', () => {
    expect(useAliasStore().permitted).toBe(false);
  });

  it('asks the browser for the permission and records the grant', async () => {
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockImplementation(async () => true);
    const store = useAliasStore();

    expect(await store.authorise()).toBe(true);

    expect(request).toHaveBeenCalledWith({ origins: ALIAS_PROVIDER_INFO.addy.origins });
    expect(store.permitted).toBe(true);
    expect(store.error).toBeNull();
  });

  it('explains a denied prompt and allows trying again', async () => {
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockImplementation(async () => false);
    const store = useAliasStore();

    expect(await store.authorise()).toBe(false);
    expect(store.permitted).toBe(false);
    expect(store.error).toContain('app.addy.io was not granted');

    request.mockImplementation(async () => true);
    expect(await store.authorise()).toBe(true);
    expect(store.permitted).toBe(true);
    expect(store.error).toBeNull();
  });

  it('reads a permission granted earlier', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(async () => true);
    const store = useAliasStore();

    await store.checkPermission();

    expect(store.permitted).toBe(true);
  });

  it('does not ask for the permission when the key is sent', async () => {
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockImplementation(async () => true);
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async () => ({
      ok: true,
      data: connected,
    })) as never);
    const store = useAliasStore();

    await store.connect('key');

    expect(request).not.toHaveBeenCalled();
    expect(store.status).toEqual(connected);
  });

  it('follows the permission being granted or removed elsewhere, until told to stop', async () => {
    let granted = true;
    vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(async () => granted);
    const listeners = new Set<() => void>();
    for (const event of [fakeBrowser.permissions.onAdded, fakeBrowser.permissions.onRemoved]) {
      vi.spyOn(event, 'addListener').mockImplementation((l) => void listeners.add(l as () => void));
      vi.spyOn(event, 'removeListener').mockImplementation(
        (l) => void listeners.delete(l as () => void),
      );
    }
    const store = useAliasStore();
    const changed = () => {
      for (const listener of listeners) listener();
    };

    const stop = store.watchPermission();
    changed();
    await vi.waitFor(() => expect(store.permitted).toBe(true));

    granted = false;
    changed();
    await vi.waitFor(() => expect(store.permitted).toBe(false));

    stop();
    expect(listeners.size).toBe(0);
  });

  it('is no longer authorised after disconnecting', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(async () => false);
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async () => ({
      ok: true,
      data: { connected: false },
    })) as never);
    const store = useAliasStore();
    store.permitted = true;

    await store.disconnect();

    expect(store.permitted).toBe(false);
  });
});
