import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleAliasConnect, handleDisableAlias } from '../../background/alias/handler';
import { getProvider } from '../../background/alias/provider';
import { getOrCreateSiteAlias } from '../../background/alias/storage';
import { createServiceIdentity } from '../../background/identity/storage';
import { describeItem, keyOf } from '../../background/vault/merge';
import { createRootIdentity } from '../../background/vault/setup';
import { deriveSitePayloadKey } from '../../background/vault/siteKey';
import { itemKey } from '../../background/vault/stamps';
import {
  readSitePayload,
  readVaultIndex,
  updateTiers,
  updateVaultIndex,
} from '../../background/vault/storage';
import {
  ALIAS_ORIGINS,
  ALIAS_PROVIDER_INFO,
  providerPermission,
} from '../../shared/aliasProviders';
import { base64ToBytes } from '../../shared/bytes';
import { AliasConnectMessageSchema } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { SitePayload } from '../../shared/vault-schema';

const KEY = 'addy_test_fake_key_123';
const ORIGIN = normalizeOrigin('https://shop.example');
const page = { sender: { url: '' } };
const ALIAS = { id: 'id-1', email: 'x1@fulana.anonaddy.me', active: true, description: null };
let calls: string[];

const json = (data: unknown, status = 200) =>
  new Response(data === null ? null : JSON.stringify(data), { status });

async function fakeAddy(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const call = `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
  calls.push(call);
  if (call === 'GET /account-details') {
    return json({ data: { username: 'fulana', subscription: null } });
  }
  if (call === 'GET /domain-options') return json({ data: ['fulana.anonaddy.me'] });
  if (call === 'GET /aliases') return json({ data: [], meta: { last_page: 1 } });
  if (call === 'POST /aliases') return json({ data: ALIAS }, 201);
  if (call === 'GET /aliases/id-1') return json({ data: ALIAS });
  return json(null, 204);
}

beforeEach(async () => {
  fakeBrowser.reset();
  calls = [];
  page.sender.url = browser.runtime.getURL('/popup.html');
  vi.stubGlobal('fetch', vi.fn(fakeAddy));
  vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => true);
  vi.spyOn(browser.permissions, 'remove').mockImplementation(async () => true);
  await createRootIdentity('correct horse battery staple');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the alias provider interface', () => {
  it('gives addy.io its own host permission and Firefox data permissions', () => {
    const addy = getProvider('addy');

    expect(addy.name).toBe('addy');
    expect(addy.origins).toEqual(['https://app.addy.io/*']);
    expect(addy.dataCollection).toEqual(['authenticationInfo', 'browsingActivity']);
    expect(ALIAS_ORIGINS).toContain(addy.origins[0]);
    for (const operation of [
      'checkAccount',
      'findAlias',
      'createAlias',
      'getAlias',
      'disableAlias',
    ]) {
      expect(addy).toHaveProperty(operation, expect.any(Function));
    }
  });

  it('builds the permission from the provider, with data collection on Firefox only', () => {
    vi.stubEnv('BROWSER', 'firefox');
    expect(providerPermission('addy')).toEqual({
      origins: ALIAS_PROVIDER_INFO.addy.origins,
      data_collection: ALIAS_PROVIDER_INFO.addy.dataCollection,
    });
    vi.stubEnv('BROWSER', 'chrome');
    expect(providerPermission('addy')).toEqual({ origins: ALIAS_PROVIDER_INFO.addy.origins });
  });

  it('has no provider to use until one is connected', () => {
    expect(() => getProvider('none')).toThrow('Connect your addy.io or SimpleLogin account');
  });

  it('checks the account, then finds, creates, reads and disables through one object', async () => {
    const addy = getProvider('addy');
    const account = { apiKey: KEY, domain: 'fulana.anonaddy.me' };

    await expect(addy.checkAccount(KEY)).resolves.toEqual({ plan: 'free', domain: account.domain });
    await expect(addy.findAlias(account, 'note')).resolves.toBeNull();
    await expect(addy.createAlias(account, 'note')).resolves.toEqual({
      id: 'id-1',
      email: 'x1@fulana.anonaddy.me',
      active: true,
    });
    await expect(addy.getAlias(account, 'id-1')).resolves.toMatchObject({ id: 'id-1' });
    await addy.disableAlias(account, 'id-1');

    expect(calls).toEqual([
      'GET /account-details',
      'GET /domain-options',
      'GET /aliases',
      'POST /aliases',
      'GET /aliases/id-1',
      'DELETE /active-aliases/id-1',
    ]);
  });

  it('asks which provider a connect is for, and only knows addy.io and SimpleLogin', () => {
    const payload = { apiKey: KEY };
    for (const provider of ['addy', 'simplelogin']) {
      const message = { type: 'ALIAS_CONNECT', payload: { provider, ...payload } };
      expect(AliasConnectMessageSchema.safeParse(message).success).toBe(true);
    }
    for (const provider of [undefined, 'none', 'other']) {
      const message = { type: 'ALIAS_CONNECT', payload: { provider, ...payload } };
      expect(AliasConnectMessageSchema.safeParse(message).success).toBe(false);
    }
  });
});

describe('the provider an alias belongs to', () => {
  async function storedAlias() {
    const index = await readVaultIndex();
    const siteKey = await deriveSitePayloadKey(
      base64ToBytes(index.rootIdentity.rootSecretB64),
      ORIGIN,
    );
    const meta = index.serviceIdentities[ORIGIN];
    if (!meta) throw new Error('no identity');
    const { aliases } = await readSitePayload(meta.payloadStorageKey, siteKey);
    return { aliases, meta, siteKey };
  }

  it('records the connected provider on the alias it creates', async () => {
    await handleAliasConnect(
      { type: 'ALIAS_CONNECT', payload: { provider: 'addy', apiKey: KEY } },
      page,
    );

    await expect(getOrCreateSiteAlias(ORIGIN)).resolves.toBe('x1@fulana.anonaddy.me');

    expect((await readVaultIndex()).aliasProviderConfig.provider).toBe('addy');
    expect((await storedAlias()).aliases).toMatchObject([
      { provider: 'addy', providerAliasId: 'id-1' },
    ]);
  });

  it('does not disable an alias through another provider than the one that made it', async () => {
    await handleAliasConnect(
      { type: 'ALIAS_CONNECT', payload: { provider: 'addy', apiKey: KEY } },
      page,
    );
    await getOrCreateSiteAlias(ORIGIN);
    const { aliases, meta, siteKey } = await storedAlias();
    await updateTiers(
      { payloadStorageKey: meta.payloadStorageKey, siteKey },
      ({ index, site }) => ({
        index,
        site: {
          ...(site as SitePayload),
          aliases: aliases.map((alias) => ({ ...alias, provider: 'simplelogin' as const })),
        },
      }),
    );
    calls = [];

    await expect(
      handleDisableAlias({ type: 'DISABLE_ALIAS', payload: { origin: ORIGIN } }, page),
    ).rejects.toThrow('made with SimpleLogin');
    expect(calls).toEqual([]);
    expect((await storedAlias()).aliases[0]?.active).toBe(true);
  });

  it('keeps the provider in the merge item, so another account is a difference', async () => {
    await createServiceIdentity(ORIGIN);
    const config = { provider: 'addy', apiKey: KEY, domain: 'fulana.anonaddy.me' } as const;
    await updateVaultIndex((draft) => ({ ...draft, aliasProviderConfig: config }));
    const item = { type: 'aliasProvider', value: config } as const;

    expect(keyOf(item, '')).toBe(itemKey.aliasProvider());
    expect(describeItem(item)).toBe('addy.io account');
  });
});

describe('two connects at once', () => {
  it('leaves the stored service with its permission', async () => {
    const allowed = new Set<string>(ALIAS_ORIGINS);
    vi.spyOn(browser.permissions, 'contains').mockImplementation(async ({ origins }) =>
      (origins ?? []).every((origin) => allowed.has(origin)),
    );
    vi.spyOn(browser.permissions, 'remove').mockImplementation(async ({ origins }) => {
      for (const origin of origins ?? []) allowed.delete(origin);
      return true;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/user_info')) return json({ is_premium: false });
        if (url.endsWith('/domain-options')) return json({ data: ['fulana.anonaddy.me'] });
        return json({ data: { username: 'fulana', subscription: null } });
      }),
    );

    const connect = (provider: 'addy' | 'simplelogin') =>
      handleAliasConnect({ type: 'ALIAS_CONNECT', payload: { provider, apiKey: KEY } }, page);
    await Promise.allSettled([connect('addy'), connect('simplelogin')]);

    const { provider } = (await readVaultIndex()).aliasProviderConfig;
    if (provider === 'none') throw new Error('nothing connected');
    expect([...allowed]).toEqual(ALIAS_PROVIDER_INFO[provider].origins);
  });
});
