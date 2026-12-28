// SimpleLogin against a fake of its API: nothing here reaches the network.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  handleAliasConnect,
  handleAliasDisconnect,
  handleDisableAlias,
} from '../../background/alias/handler';
import { getProvider } from '../../background/alias/provider';
import { getOrCreateSiteAlias } from '../../background/alias/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { readVaultIndex } from '../../background/vault/storage';
import { ALIAS_PROVIDER_INFO, providerPermission } from '../../shared/aliasProviders';
import { normalizeOrigin } from '../../shared/origin';
import config from '../../wxt.config';

const KEY = 'sl_test_fake_key_123';
const ORIGIN = normalizeOrigin('https://shop.example');
const NOTE = `Identity Firewall: ${ORIGIN}`;
const ORIGIN_PATTERN = 'https://app.simplelogin.io/*';
const page = { sender: { url: '' } };
const account = { apiKey: KEY };

interface Alias {
  id: number;
  email: string;
  enabled: boolean;
  note: string | null;
}

let aliases: Alias[];
let calls: string[];
let premium: boolean;
let permitted: boolean;
// Answers the next matching request in place of the fake's own behaviour.
let fail: { match: string; status: number | 'offline' | 'reply-lost' } | null;
// Runs between reading an alias and toggling it, like a click on SimpleLogin's site.
let beforeToggle: (() => void) | null;

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

async function fakeSimpleLogin(input: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const path = url.pathname.replace('/api', '');
  const call = `${method} ${path}`;
  calls.push(call);
  expect(url.origin).toBe('https://app.simplelogin.io');
  expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' });

  const failure = fail && call.startsWith(fail.match) ? fail.status : null;
  if (failure === 'offline') throw new TypeError(`Failed to fetch ${KEY}`);
  if (typeof failure === 'number') return json({ error: `bad ${KEY}` }, failure);
  if (new Headers(init?.headers).get('Authentication') !== KEY) return json({}, 401);

  if (call === 'GET /user_info') {
    return json({ name: 'Fulana', email: 'fulana.real@mail.example', is_premium: premium });
  }
  if (call === 'POST /v2/aliases') {
    const { query } = JSON.parse(String(init?.body));
    const pageId = Number(url.searchParams.get('page_id'));
    const found = aliases.filter(
      (a) => (!url.searchParams.has('enabled') || a.enabled) && a.note?.includes(query),
    );
    return json({ aliases: found.slice(pageId * 20, pageId * 20 + 20) });
  }
  if (call === 'POST /alias/random/new') {
    const { note } = JSON.parse(String(init?.body));
    const id = aliases.length + 1;
    const alias = { id, email: `x${id}@sl.example`, enabled: true, note };
    aliases.push(alias);
    if (failure === 'reply-lost') throw new TypeError('connection reset');
    return json(alias, 201);
  }
  const alias = aliases.find((a) => path.startsWith(`/aliases/${a.id}`));
  if (!alias) return json({ error: 'not found' }, 404);
  if (call === `GET /aliases/${alias.id}`) return json(alias);
  if (call === `POST /aliases/${alias.id}/toggle`) {
    beforeToggle?.();
    beforeToggle = null;
    alias.enabled = !alias.enabled;
    if (failure === 'reply-lost') throw new TypeError('connection reset');
    return json({ enabled: alias.enabled });
  }
  return json({ error: 'unexpected' }, 405);
}

const simpleLogin = () => getProvider('simplelogin');
const posts = () => calls.filter((call) => call === 'POST /alias/random/new').length;

function connect() {
  return handleAliasConnect(
    { type: 'ALIAS_CONNECT', payload: { provider: 'simplelogin', apiKey: KEY } },
    page,
  );
}

beforeEach(async () => {
  fakeBrowser.reset();
  aliases = [];
  calls = [];
  premium = false;
  permitted = true;
  fail = null;
  beforeToggle = null;
  page.sender.url = browser.runtime.getURL('/popup.html');
  vi.stubGlobal('fetch', vi.fn(fakeSimpleLogin));
  vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => permitted);
  vi.spyOn(browser.permissions, 'remove').mockImplementation(async ({ origins }) => {
    if (origins?.includes(ORIGIN_PATTERN)) permitted = false;
    return true;
  });
  await createRootIdentity('correct horse battery staple');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('SimpleLogin permission', () => {
  type Env = { browser: string; manifestVersion: 2 | 3 };
  type Manifest = { optional_host_permissions?: string[]; optional_permissions?: string[] };
  const build = (env: Env) => (config.manifest as (env: Env) => Manifest)(env);

  it('is an optional host permission of its own in both manifests', () => {
    const chrome = build({ browser: 'chrome', manifestVersion: 3 });
    const firefox = build({ browser: 'firefox', manifestVersion: 2 });

    expect(chrome.optional_host_permissions).toContain(ORIGIN_PATTERN);
    expect(firefox.optional_permissions).toContain(ORIGIN_PATTERN);
    for (const list of [chrome.optional_host_permissions, firefox.optional_permissions]) {
      expect(list).not.toContain('<all_urls>');
      expect(list?.every((origin) => !origin.startsWith('*'))).toBe(true);
    }
  });

  it('asks for app.simplelogin.io only, with the data permissions on Firefox', () => {
    expect(simpleLogin().origins).toEqual([ORIGIN_PATTERN]);
    vi.stubEnv('BROWSER', 'firefox');
    expect(providerPermission('simplelogin')).toEqual({
      origins: [ORIGIN_PATTERN],
      data_collection: ALIAS_PROVIDER_INFO.simplelogin.dataCollection,
    });
    vi.stubEnv('BROWSER', 'chrome');
    expect(providerPermission('simplelogin')).toEqual({ origins: [ORIGIN_PATTERN] });
  });

  it('on connect, removes only the permissions of other providers that are granted', async () => {
    const remove = vi.mocked(browser.permissions.remove);
    vi.mocked(browser.permissions.contains).mockImplementation(
      async ({ origins }) => origins?.includes(ORIGIN_PATTERN) ?? false,
    );

    await connect();

    expect(remove).not.toHaveBeenCalled();
  });

  it('on a switch, gives up only the old origin: the Firefox data permissions are shared', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    const remove = vi.mocked(browser.permissions.remove);

    await connect();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith({ origins: [ALIAS_PROVIDER_INFO.addy.origins[0]] });
  });

  it('on disconnect, gives up every origin with the data permissions', async () => {
    vi.stubEnv('BROWSER', 'firefox');
    const remove = vi.mocked(browser.permissions.remove);
    await connect();
    remove.mockClear();

    await handleAliasDisconnect({ type: 'ALIAS_DISCONNECT' }, page);

    expect(remove).toHaveBeenCalledWith(providerPermission('addy'));
    expect(remove).toHaveBeenCalledWith(providerPermission('simplelogin'));
  });

  it('calls nothing without the permission', async () => {
    permitted = false;

    await expect(simpleLogin().checkAccount(KEY)).rejects.toThrow(
      'Access to app.simplelogin.io is not allowed',
    );
    expect(calls).toEqual([]);
  });
});

describe('the SimpleLogin adapter', () => {
  it('checks the key and reports the plan, nothing about the person', async () => {
    await expect(simpleLogin().checkAccount(KEY)).resolves.toEqual({ plan: 'free' });
    premium = true;
    await expect(simpleLogin().checkAccount(KEY)).resolves.toEqual({ plan: 'premium' });
    await expect(simpleLogin().checkAccount('wrong')).rejects.toThrow(
      'SimpleLogin rejected the API key',
    );
    expect(calls).toEqual(['GET /user_info', 'GET /user_info', 'GET /user_info']);
  });

  it('creates a random alias carrying the site note', async () => {
    await expect(simpleLogin().createAlias(account, NOTE)).resolves.toEqual({
      id: '1',
      email: 'x1@sl.example',
      active: true,
    });
    expect(aliases[0]?.note).toBe(NOTE);
    expect(calls).toEqual(['POST /alias/random/new']);
  });

  it('finds only an enabled alias with the exact note, across pages', async () => {
    for (let i = 0; i < 25; i++) {
      aliases.push({ id: i + 1, email: `o${i}@sl.example`, enabled: true, note: `${NOTE} copy` });
    }
    aliases.push({ id: 26, email: 'off@sl.example', enabled: false, note: NOTE });
    aliases.push({ id: 27, email: 'mine@sl.example', enabled: true, note: NOTE });

    await expect(simpleLogin().findAlias(account, NOTE)).resolves.toEqual({
      id: '27',
      email: 'mine@sl.example',
      active: true,
    });
    expect(calls).toEqual(['POST /v2/aliases', 'POST /v2/aliases']);
    aliases.pop();
    await expect(simpleLogin().findAlias(account, NOTE)).resolves.toBeNull();
  });

  it('reads the state of an alias', async () => {
    aliases.push({ id: 7, email: 'a@sl.example', enabled: false, note: NOTE });

    await expect(simpleLogin().getAlias(account, '7')).resolves.toEqual({
      id: '7',
      email: 'a@sl.example',
      active: false,
    });
  });

  it('disables an enabled alias, and never deletes it', async () => {
    aliases.push({ id: 7, email: 'a@sl.example', enabled: true, note: NOTE });

    await simpleLogin().disableAlias(account, '7');

    expect(aliases[0]?.enabled).toBe(false);
    expect(calls).toEqual(['GET /aliases/7', 'POST /aliases/7/toggle']);
  });

  it('leaves an already disabled alias disabled', async () => {
    aliases.push({ id: 7, email: 'a@sl.example', enabled: false, note: NOTE });

    await simpleLogin().disableAlias(account, '7');

    expect(aliases[0]?.enabled).toBe(false);
    expect(calls).toEqual(['GET /aliases/7']);
  });

  it('turns it off again when it was disabled between the read and the toggle', async () => {
    aliases.push({ id: 7, email: 'a@sl.example', enabled: true, note: NOTE });
    beforeToggle = () => {
      if (aliases[0]) aliases[0].enabled = false;
    };

    await simpleLogin().disableAlias(account, '7');

    expect(aliases[0]?.enabled).toBe(false);
    expect(calls.every((call) => !call.startsWith('DELETE'))).toBe(true);
  });

  it.each([
    [400, 'SimpleLogin refused the request. Your plan may have reached its alias limit.'],
    [401, 'SimpleLogin rejected the API key. Connect again with a valid key.'],
    [403, 'SimpleLogin refused this request for your account.'],
    [404, 'SimpleLogin does not have this alias in the connected account.'],
    [429, 'SimpleLogin limit reached (new aliases or requests). Try again later.'],
    [500, 'SimpleLogin returned an error (HTTP 500).'],
    ['offline', 'Could not reach SimpleLogin. Check your connection and try again.'],
  ] as const)('answers %s with a fixed message, never the reply', async (status, text) => {
    fail = { match: 'POST /alias/random/new', status };

    await expect(simpleLogin().createAlias(account, NOTE)).rejects.toThrow(new Error(text));
  });

  it('rejects a reply it does not understand', async () => {
    const unknownReply = async () => json({ alias: 'x@sl.example' }, 201);
    vi.stubGlobal('fetch', vi.fn(unknownReply));

    await expect(simpleLogin().createAlias(account, NOTE)).rejects.toThrow(
      'SimpleLogin sent an unexpected response.',
    );
  });
});

describe('SimpleLogin connected', () => {
  it('stores the plan and makes the site alias with SimpleLogin', async () => {
    await expect(connect()).resolves.toEqual({
      connected: true,
      provider: 'simplelogin',
      plan: 'free',
      domain: null,
    });

    await expect(getOrCreateSiteAlias(ORIGIN)).resolves.toBe('x1@sl.example');

    expect((await readVaultIndex()).aliasProviderConfig).toMatchObject({
      provider: 'simplelogin',
      apiKey: KEY,
      plan: 'free',
    });
    expect(aliases).toMatchObject([{ note: NOTE, enabled: true }]);
  });

  it('reuses the alias it created when the reply was lost, making no second one', async () => {
    await connect();
    fail = { match: 'POST /alias/random/new', status: 'reply-lost' };

    await expect(getOrCreateSiteAlias(ORIGIN)).rejects.toThrow('Could not reach SimpleLogin');
    fail = null;
    await expect(getOrCreateSiteAlias(ORIGIN)).resolves.toBe('x1@sl.example');

    expect(posts()).toBe(1);
    expect(aliases).toHaveLength(1);
  });

  it('does not reuse an alias of the site that this extension did not create', async () => {
    await connect();
    aliases.push({ id: 1, email: 'own@sl.example', enabled: true, note: 'shop.example' });

    await expect(getOrCreateSiteAlias(ORIGIN)).resolves.toBe('x2@sl.example');
  });

  it('disables from the Dashboard and keeps it disabled when pressed again', async () => {
    await connect();
    await getOrCreateSiteAlias(ORIGIN);
    fail = { match: 'POST /aliases/1/toggle', status: 'reply-lost' };
    const disable = () =>
      handleDisableAlias({ type: 'DISABLE_ALIAS', payload: { origin: ORIGIN } }, page);

    await expect(disable()).rejects.toThrow('Could not reach SimpleLogin');
    fail = null;
    await disable();

    expect(aliases[0]?.enabled).toBe(false);
    expect(calls.filter((call) => call.endsWith('/toggle'))).toHaveLength(1);
    await expect(getOrCreateSiteAlias(ORIGIN)).rejects.toThrow('disabled');
    expect(posts()).toBe(1);
  });
});
