import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { aliasStatus, handleAliasDisconnect } from '../../background/alias/handler';
import { createRootIdentity } from '../../background/vault/setup';
import { ALIAS_PROVIDER_INFO } from '../../shared/aliasProviders';
import { useAliasStore } from '../../stores/alias.store';

const extensionPage = { sender: { url: browser.runtime.getURL('/popup.html') } };
const { origins: addyOrigins, dataCollection } = ALIAS_PROVIDER_INFO.addy;
const origins = { origins: addyOrigins };
const withData = { origins: addyOrigins, data_collection: dataCollection };

describe('addy.io permission and the Firefox data collection permissions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('asks Firefox for the origin and the data collection in one request', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockImplementation(async () => true);

    expect(await useAliasStore().authorise()).toBe(true);

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(withData);
  });

  it('asks Chrome for the origin only', async () => {
    vi.stubEnv('BROWSER', 'chrome');
    const request = vi
      .spyOn(fakeBrowser.permissions, 'request')
      .mockImplementation(async () => true);

    await useAliasStore().authorise();

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(origins);
  });

  it('checks both on Firefox, so a missing data permission is not authorised', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    const contains = vi
      .spyOn(fakeBrowser.permissions, 'contains')
      .mockImplementation(async (permissions) => !('data_collection' in permissions));
    const store = useAliasStore();

    await store.checkPermission();

    expect(contains).toHaveBeenCalledWith(withData);
    expect(store.permitted).toBe(false);
  });

  it('reports addy.io as not connected on Firefox without the data permission', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(
      async (permissions) => !('data_collection' in permissions),
    );

    const config = {
      provider: 'addy',
      apiKey: 'key',
      plan: 'free',
      domain: 'a.anonaddy.me',
    } as const;

    expect(await aliasStatus(config)).toEqual({
      connected: false,
      provider: null,
      plan: null,
      domain: null,
    });
  });

  it('removes both when disconnecting on Firefox, even with only the origin granted', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    const remove = vi.spyOn(fakeBrowser.permissions, 'remove').mockImplementation(async () => true);
    vi.spyOn(fakeBrowser.permissions, 'contains').mockImplementation(
      async (permissions) => !('data_collection' in permissions),
    );
    await createRootIdentity('correct horse battery staple');

    await handleAliasDisconnect({ type: 'ALIAS_DISCONNECT' }, extensionPage);

    expect(remove).toHaveBeenCalledWith(withData);
  });
});
