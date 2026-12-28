// The whole alias flow against a fake addy.io: nothing here reaches the network.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  handleAliasConnect,
  handleAliasDisconnect,
  handleAliasStatus,
  handleDisableAlias,
  handleGetAliases,
} from '../../../../background/alias/handler';
import {
  handleGetPendingRequest,
  handleSubmitFieldDecisions,
} from '../../../../background/firewall/handler';
import { handleFormDetected } from '../../../../background/formDetection/handler';
import { setPolicy } from '../../../../background/policy/storage';
import { handleRuntimeMessage } from '../../../../background/router/dispatch';
import { setAppSettings } from '../../../../background/settings/storage';
import { setPersonalData } from '../../../../background/vault/personalData/storage';
import { createRootIdentity } from '../../../../background/vault/setup';
import { readVaultIndex, updateVaultIndex } from '../../../../background/vault/storage';
import { AliasConnectMessageSchema, type FormDetectedMessage } from '../../../../shared/messages';

const KEY = 'addy_test_fake_key_123';
const ORIGIN = 'https://shop.example';
const REAL_EMAIL = 'fulana.real@mail.example';
const FIELD = '0:email';

interface Alias {
  id: string;
  email: string;
  active: boolean;
  description: string | null;
}

let aliases: Alias[];
let calls: string[];
// Answers the next matching request in place of the fake's own behaviour.
let fail: { match: string; status: number | 'offline' | 'reply-lost' } | null;
let permitted: boolean;
let relayed: Record<string, string>[];

const json = (data: unknown, status = 200) =>
  new Response(data === null ? null : JSON.stringify(data), { status });

async function fakeAddy(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  const path = url.pathname.replace('/api/v1', '');
  const call = `${method} ${path}`;
  calls.push(call);
  expect(url.origin).toBe('https://app.addy.io');
  expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' });

  const failure = fail && call.startsWith(fail.match) ? fail.status : null;
  if (failure === 'offline') throw new TypeError(`Failed to fetch ${KEY}`);
  if (typeof failure === 'number') return json({ message: KEY }, failure);
  if (new Headers(init?.headers).get('Authorization') !== `Bearer ${KEY}`) return json({}, 401);

  if (call === 'GET /account-details') {
    return json({ data: { username: 'fulana', subscription: null } });
  }
  if (call === 'GET /domain-options') {
    return json({ data: ['anonaddy.me', 'fulana.anonaddy.com', 'fulana.anonaddy.me'] });
  }
  if (call === 'GET /aliases') {
    const search = url.searchParams.get('filter[search]') ?? '';
    if (search.length > 50) return json({}, 422);
    const found = aliases.filter((a) => a.description?.includes(search));
    const size = Number(url.searchParams.get('page[size]'));
    const page = Number(url.searchParams.get('page[number]'));
    return json({
      data: found.slice((page - 1) * size, page * size),
      meta: { last_page: Math.max(1, Math.ceil(found.length / size)) },
    });
  }
  if (call === 'POST /aliases') {
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ domain: 'fulana.anonaddy.me', format: 'random_characters' });
    const alias = {
      id: `id-${aliases.length + 1}`,
      email: `x${aliases.length + 1}@${body.domain}`,
      active: true,
      description: body.description,
    };
    aliases.push(alias);
    if (failure === 'reply-lost') throw new TypeError('connection reset');
    return json({ data: alias }, 201);
  }
  const alias = aliases.find((a) => path.endsWith(a.id));
  if (!alias) return json({}, 404);
  if (method === 'DELETE') {
    alias.active = false;
    if (failure === 'reply-lost') throw new TypeError('connection reset');
    return json(null, 204);
  }
  return json({ data: alias });
}

// tabs.get is overloaded, so the mock's value type resolves to void.
const tab = (url: string) => ({ url }) as never;
const page = { sender: { url: '' } };
const contentScript = { sender: { url: `${ORIGIN}/signup` } };
const posts = () => calls.filter((call) => call === 'POST /aliases').length;

function connect(apiKey = KEY, ctx = page) {
  return handleAliasConnect({ type: 'ALIAS_CONNECT', payload: { provider: 'addy', apiKey } }, ctx);
}

async function visit(origin = ORIGIN): Promise<void> {
  const message: FormDetectedMessage = {
    type: 'FORM_DETECTED',
    payload: {
      origin,
      url: `${origin}/signup`,
      detectedAt: 1000,
      forms: [
        {
          formIndex: 0,
          action: null,
          method: null,
          fields: [
            {
              tagName: 'input',
              type: 'email',
              name: 'email',
              id: null,
              required: true,
              autocomplete: null,
            },
          ],
        },
      ],
    },
  };
  await handleFormDetected(message, { sender: { tab: { id: 1 } } } as Parameters<
    typeof handleFormDetected
  >[1]);
}

function click(origin = ORIGIN) {
  return handleSubmitFieldDecisions({
    type: 'SUBMIT_FIELD_DECISIONS',
    payload: { origin, tabId: 1, formIndex: 0, decisions: { [FIELD]: 'alias' } },
  });
}

const pending = () =>
  handleGetPendingRequest({ type: 'GET_PENDING_REQUEST', payload: { origin: ORIGIN } });

beforeEach(async () => {
  fakeBrowser.reset();
  aliases = [];
  calls = [];
  fail = null;
  permitted = true;
  relayed = [];
  page.sender.url = browser.runtime.getURL('/popup.html');
  vi.stubGlobal('fetch', vi.fn(fakeAddy));
  vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => permitted);
  vi.spyOn(browser.permissions, 'remove').mockImplementation(async ({ origins }) => {
    if (origins?.includes('https://app.addy.io/*')) permitted = false;
    return true;
  });
  vi.spyOn(browser.tabs, 'get').mockImplementation(async () => tab(`${ORIGIN}/signup`));
  vi.spyOn(browser.tabs, 'sendMessage').mockImplementation((async (
    _tabId: number,
    message: { payload: { values: Record<string, string> } },
  ) => {
    relayed.push(message.payload.values);
    return Object.keys(message.payload.values);
  }) as typeof browser.tabs.sendMessage);
  vi.spyOn(browser.action, 'setBadgeText').mockImplementation(async () => {});

  await createRootIdentity('correct horse battery staple');
  await setPersonalData({ email: REAL_EMAIL });
  await setPolicy({ scope: { kind: 'global' }, fieldType: 'email', action: 'alias' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('connecting addy.io', () => {
  it('stores the key only inside the encrypted vault', async () => {
    await expect(connect()).resolves.toEqual({
      connected: true,
      provider: 'addy',
      plan: 'free',
      domain: 'fulana.anonaddy.me',
    });

    expect((await readVaultIndex()).aliasProviderConfig.apiKey).toBe(KEY);
    expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain(KEY);
  });

  it('keeps nothing when the key is wrong', async () => {
    await expect(connect('wrong')).rejects.toThrow('rejected the API key');
    expect((await readVaultIndex()).aliasProviderConfig).toEqual({ provider: 'none' });
  });

  it('makes no request without the permission', async () => {
    permitted = false;
    await expect(connect()).rejects.toThrow('not allowed');
    expect(calls).toEqual([]);
  });

  it('refuses a content script and a key that cannot be a header', async () => {
    await expect(connect(KEY, contentScript)).rejects.toThrow('NOT_ALLOWED');
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, contentScript)).rejects.toThrow(
      'NOT_ALLOWED',
    );
    const message = { type: 'ALIAS_CONNECT', payload: { provider: 'addy', apiKey: 'a\nb' } };
    expect(AliasConnectMessageSchema.safeParse(message).success).toBe(false);
  });

  it('does not write the key back after a disconnect', async () => {
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      if (input.endsWith('/domain-options')) {
        await handleAliasDisconnect({ type: 'ALIAS_DISCONNECT' }, page);
      }
      return fakeAddy(input, init);
    });

    await expect(connect()).rejects.toThrow('disconnected while connecting');
    expect((await readVaultIndex()).aliasProviderConfig).toEqual({ provider: 'none' });
  });

  it('never writes the key to the dev log', async () => {
    await setAppSettings({ logLevel: 'debug' });
    for (const status of [401, 'offline'] as const) {
      fail = { match: 'GET /account-details', status };
      await new Promise((resolve) => {
        handleRuntimeMessage(
          { type: 'ALIAS_CONNECT', payload: { provider: 'addy', apiKey: KEY } },
          page.sender,
          resolve,
        );
      });
    }
    await vi.waitFor(async () => {
      const stored = JSON.stringify(await fakeBrowser.storage.local.get(null));
      expect(stored).toContain('dispatch handler threw');
      expect(stored).not.toContain(KEY);
    });
  });
});

describe('with an e-mail to alias rule', () => {
  it('does not create or fill anything on a visit', async () => {
    await connect();
    calls = [];
    await visit();

    expect(calls).toEqual([]);
    expect(relayed).toEqual([]);
    expect((await pending()).resolvedActions['0:0:email']).toBe('alias');
  });

  it('offers alias before connecting and calls nothing', async () => {
    await visit();
    const request = await pending();
    expect(request.availableResponses['0:0:email']).toContain('alias');
    expect(request.aliasReady).toBe(false);
    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('Connect your addy.io or SimpleLogin account'),
    });
    expect(calls).toEqual([]);
    expect(relayed).toEqual([]);
  });

  it('creates one alias on the click, then reuses it, without asking again', async () => {
    await connect();
    await visit();
    await click();

    const email = aliases[0]?.email ?? '';
    expect(relayed).toEqual([{ [FIELD]: email }]);
    expect(aliases[0]?.description).toBe(`Identity Firewall: ${ORIGIN}`);
    expect((await readVaultIndex()).privacyLedger.at(-1)?.disclosedFields).toEqual({
      email: 'alias',
    });

    calls = [];
    relayed = [];
    await visit();
    await click();
    expect(relayed).toEqual([{ [FIELD]: email }, { [FIELD]: email }]);
    expect(calls).toEqual([]);
  });

  it('creates one alias for repeated clicks', async () => {
    await connect();
    await visit();
    // A slow search: without the queue, all three clicks would see no alias yet.
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      const reply = await fakeAddy(input, init);
      if (input.includes('/aliases?')) await new Promise((resolve) => setTimeout(resolve, 50));
      return reply;
    });
    await Promise.all([click(), click(), click()]);

    expect(posts()).toBe(1);
    expect(new Set(relayed.map((values) => values[FIELD])).size).toBe(1);
  });

  it('gives each site its own alias', async () => {
    await connect();
    await visit();
    await visit('https://other.example');
    await click();
    vi.mocked(browser.tabs.get).mockResolvedValue(tab('https://other.example/'));
    await click('https://other.example');

    expect(posts()).toBe(2);
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toEqual([
      { origin: 'https://other.example', email: aliases[1]?.email, active: true, provider: 'addy' },
      { origin: ORIGIN, email: aliases[0]?.email, active: true, provider: 'addy' },
    ]);
  });

  it('finds the alias again when the reply to its creation was lost', async () => {
    await connect();
    await visit();
    fail = { match: 'POST /aliases', status: 'reply-lost' };
    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('Could not reach addy.io'),
    });
    fail = null;
    await click();

    expect(aliases).toHaveLength(1);
    expect(relayed).toEqual([{ [FIELD]: aliases[0]?.email }]);
  });

  // Sites whose address starts with this one match the same search.
  const fillPageOne = () => {
    aliases = Array.from({ length: 100 }, (_, i) => ({
      id: `other-${i}`,
      email: `o${i}@fulana.anonaddy.me`,
      active: true,
      description: `Identity Firewall: ${ORIGIN}.br${i}`,
    }));
    aliases.push({
      id: 'mine',
      email: 'mine@fulana.anonaddy.me',
      active: true,
      description: `Identity Firewall: ${ORIGIN}`,
    });
  };

  it('finds an earlier alias past the first page', async () => {
    fillPageOne();
    await connect();
    await visit();
    await click();

    expect(posts()).toBe(0);
    expect(relayed).toEqual([{ [FIELD]: 'mine@fulana.anonaddy.me' }]);
  });

  it('creates nothing when a later page fails', async () => {
    fillPageOne();
    await connect();
    await visit();
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      if (input.includes('page%5Bnumber%5D=2')) return json({}, 500);
      return fakeAddy(input, init);
    });

    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('HTTP 500'),
    });
    expect(posts()).toBe(0);
  });

  it.each([
    ['searching', 'GET', 0],
    ['creating', 'POST', 1],
  ])('saves nothing when the account changes while %s', async (_name, method, created) => {
    await connect();
    await visit();
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      const reply = await fakeAddy(input, init);
      if (input.includes('/aliases') && (init?.method ?? 'GET') === method) {
        await updateVaultIndex((draft) => ({
          ...draft,
          aliasProviderConfig: { ...draft.aliasProviderConfig, domain: 'other.anonaddy.me' },
        }));
      }
      return reply;
    });

    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('account changed'),
    });
    expect(posts()).toBe(created);
    expect(relayed).toEqual([]);
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toEqual([]);
  });

  it('stops filling an alias disabled while earlier forms were being filled', async () => {
    await connect();
    await visit();
    await click();
    relayed = [];
    vi.mocked(browser.tabs.sendMessage).mockImplementationOnce(async () => {
      await handleDisableAlias({ type: 'DISABLE_ALIAS', payload: { origin: ORIGIN } }, page);
      return [FIELD];
    });
    const form = (formIndex: number) => ({
      formIndex,
      action: null,
      method: null,
      fields: [
        {
          tagName: 'input' as const,
          type: 'email',
          name: 'email',
          id: null,
          required: true,
          autocomplete: null,
        },
      ],
    });
    vi.mocked(browser.tabs.sendMessage).mockClear();

    await handleFormDetected(
      {
        type: 'FORM_DETECTED',
        payload: {
          origin: ORIGIN,
          url: `${ORIGIN}/signup`,
          detectedAt: 2000,
          forms: [form(0), form(1)],
        },
      },
      { sender: { tab: { id: 1 } } } as Parameters<typeof handleFormDetected>[1],
    );

    expect(browser.tabs.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('creates the alias of a long address and finds it again', async () => {
    const origin = 'https://accounts.longshopname.example.com';
    vi.mocked(browser.tabs.get).mockResolvedValue(tab(`${origin}/signup`));
    await connect();
    await visit(origin);
    fail = { match: 'POST /aliases', status: 'reply-lost' };
    await expect(click(origin)).resolves.toMatchObject({
      aliasError: expect.stringContaining('Could not reach addy.io'),
    });
    fail = null;
    await click(origin);

    expect(aliases.map((a) => a.description)).toEqual([`Identity Firewall: ${origin}`]);
    expect(relayed).toEqual([{ [FIELD]: aliases[0]?.email }]);
  });

  it.each([
    [429, 'limit reached'],
    [401, 'rejected the API key'],
    [500, 'HTTP 500'],
    ['offline', 'Could not reach addy.io'],
  ] as const)(
    'never fills the e-mail, above all not the real one, on %s',
    async (status, message) => {
      await connect();
      await visit();
      fail = { match: 'POST /aliases', status };

      const { aliasError, resolvedValues } = await click();

      expect(aliasError).toContain(message);
      expect(aliasError).not.toContain(KEY);
      expect(resolvedValues).toEqual({});
      expect(relayed).toEqual([]);
      const ledger = (await readVaultIndex()).privacyLedger;
      expect(ledger.map((entry) => entry.disclosedFields)).toEqual([{}]);
    },
  );

  it('fills the other fields when the alias fails, asking addy.io once', async () => {
    await setPersonalData({ firstName: 'Fulana Sintetica', email: REAL_EMAIL });
    await connect();
    const field = {
      tagName: 'input' as const,
      id: null,
      required: true,
      autocomplete: null,
    };
    await handleFormDetected(
      {
        type: 'FORM_DETECTED',
        payload: {
          origin: ORIGIN,
          url: `${ORIGIN}/signup`,
          detectedAt: Date.now(),
          forms: [
            {
              formIndex: 0,
              action: null,
              method: null,
              fields: [
                { ...field, type: 'email', name: 'email' },
                { ...field, type: 'email', name: 'email-again' },
                { ...field, type: 'text', name: 'name' },
              ],
            },
          ],
        },
      },
      { sender: { tab: { id: 1 } } } as Parameters<typeof handleFormDetected>[1],
    );
    fail = { match: 'POST /aliases', status: 429 };

    const { aliasError } = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: ORIGIN,
        tabId: 1,
        formIndex: 0,
        decisions: { [FIELD]: 'alias', '1:email-again': 'alias', '2:name': 'real' },
      },
    });

    expect(aliasError).toContain('limit reached');
    expect(relayed).toEqual([{ '2:name': 'Fulana Sintetica' }]);
    expect(posts()).toBe(1);
  });

  it('does not fill a tab that left the site while the alias was created', async () => {
    await connect();
    await visit();
    vi.mocked(browser.tabs.get)
      .mockResolvedValueOnce(tab(`${ORIGIN}/`))
      .mockResolvedValue(tab('https://evil.example/'));

    await expect(click()).rejects.toThrow('no longer showing');
    expect(relayed).toEqual([]);
  });
});

describe('disabling and disconnecting', () => {
  beforeEach(async () => {
    await connect();
    await visit();
    await click();
    calls = [];
    relayed = [];
  });

  const disable = () =>
    handleDisableAlias({ type: 'DISABLE_ALIAS', payload: { origin: ORIGIN } }, page);

  it('disables at addy.io and stops filling it, without making another', async () => {
    await disable();

    expect(calls).toEqual(['DELETE /active-aliases/id-1']);
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toMatchObject([
      { origin: ORIGIN, active: false },
    ]);
    await visit();
    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('disabled'),
    });
    expect(relayed).toEqual([]);
    expect(posts()).toBe(0);
  });

  it('still knows the alias when the index count was never saved', async () => {
    await updateVaultIndex((draft) => ({
      ...draft,
      serviceIdentities: Object.fromEntries(
        Object.entries(draft.serviceIdentities).map(([origin, meta]) => [
          origin,
          { ...meta, aliasCount: 0 },
        ]),
      ),
    }));

    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toHaveLength(1);
    await click();
    expect(relayed).toEqual([{ [FIELD]: aliases[0]?.email }]);
    expect(posts()).toBe(0);
  });

  it('does not fill after a disable whose reply was lost', async () => {
    fail = { match: 'DELETE', status: 'reply-lost' };
    await expect(disable()).rejects.toThrow('Could not reach addy.io');
    fail = null;

    // The Dashboard still offers Disable, and a visit fills nothing.
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toMatchObject([
      { active: true },
    ]);
    await visit();
    expect(relayed).toEqual([]);
    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('alias for this site is disabled'),
    });
    expect(relayed).toEqual([]);
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toMatchObject([
      { active: false },
    ]);
  });

  it('asks to disable again when addy.io never got the first request', async () => {
    fail = { match: 'DELETE', status: 'offline' };
    await expect(disable()).rejects.toThrow('Could not reach addy.io');
    fail = null;

    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('Press Disable again'),
    });
    expect(relayed).toEqual([]);
    await disable();
    await expect(click()).resolves.toMatchObject({
      aliasError: expect.stringContaining('alias for this site is disabled'),
    });
    expect(posts()).toBe(0);
  });

  it('uses it again once enabled on addy.io', async () => {
    await disable();
    if (aliases[0]) aliases[0].active = true;
    await click();

    expect(relayed).toEqual([{ [FIELD]: aliases[0]?.email }]);
    expect(posts()).toBe(0);
  });

  it('keeps the alias listed when disabling fails', async () => {
    fail = { match: 'DELETE', status: 'offline' };
    await expect(disable()).rejects.toThrow('Could not reach addy.io');
    await expect(handleGetAliases({ type: 'GET_ALIASES' }, page)).resolves.toMatchObject([
      { active: true },
    ]);
  });

  it('forgets the key on disconnect and still fills the aliases it has', async () => {
    await handleAliasDisconnect({ type: 'ALIAS_DISCONNECT' }, page);

    expect((await readVaultIndex()).aliasProviderConfig).toEqual({ provider: 'none' });
    await expect(handleAliasStatus({ type: 'ALIAS_STATUS' }, page)).resolves.toMatchObject({
      connected: false,
    });
    await click();
    expect(relayed).toEqual([{ [FIELD]: aliases[0]?.email }]);
    expect(calls).toEqual([]);
  });
});
