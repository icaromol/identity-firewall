// E-mail aliases against the real build, with addy.io faked at the network: the
// browser is also told it cannot resolve app.addy.io (fixtures/extension.ts).
// A copy of the build holds the host permissions Playwright cannot click to
// grant ('activeTab' for the popup, app.addy.io on connect).

import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

const FILL_BUTTON = /^Fill (\d+ fields?|nothing)$/;
type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
    tabs: { query: (q: object) => Promise<{ url?: string }[]> };
  };
};

const KEY = 'addy_test_fake_key_123';
const REAL_EMAIL = 'fulana.real@mail.example';
const ALIAS = 'q1w2e3r4@fulana.anonaddy.me';

test.use({
  // biome-ignore lint/correctness/noEmptyPattern: required by Playwright
  extensionPath: async ({}, use) => {
    const copy = await mkdtemp(path.join(tmpdir(), 'formmask-e2e-'));
    await cp(path.join(import.meta.dirname, '../../.output/chrome-mv3'), copy, { recursive: true });
    const manifestPath = path.join(copy, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
    expect(manifest.optional_host_permissions).toEqual([
      'https://app.addy.io/*',
      'https://app.simplelogin.io/*',
    ]);
    expect(manifest.host_permissions).toBeUndefined();
    manifest.optional_host_permissions = ['https://app.simplelogin.io/*'];
    manifest.host_permissions = ['http://127.0.0.1/*', 'https://app.addy.io/*'];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await use(copy);
  },
});

interface FakeAddy {
  calls: string[];
  offline: boolean;
}

async function fakeAddy(context: BrowserContext): Promise<FakeAddy> {
  const fake: FakeAddy = { calls: [], offline: false };
  const aliases: object[] = [];
  await context.route('https://app.addy.io/**', async (route) => {
    const request = route.request();
    const call = `${request.method()} ${new URL(request.url()).pathname.replace('/api/v1', '')}`;
    fake.calls.push(call);
    if (fake.offline) return route.abort('internetdisconnected');
    if (request.headers().authorization !== `Bearer ${KEY}`) return route.fulfill({ status: 401 });
    if (call === 'GET /account-details') {
      return route.fulfill({ json: { data: { username: 'fulana', subscription: null } } });
    }
    if (call === 'GET /domain-options') {
      return route.fulfill({ json: { data: ['anonaddy.me', 'fulana.anonaddy.me'] } });
    }
    if (call === 'GET /aliases') {
      const search = new URL(request.url()).searchParams.get('filter[search]') ?? '';
      if (search.length > 50) return route.fulfill({ status: 422 });
      return route.fulfill({ json: { data: aliases, meta: { last_page: 1 } } });
    }
    if (call === 'POST /aliases') {
      const { description } = request.postDataJSON();
      const alias = { id: 'id-1', email: ALIAS, active: true, description };
      aliases.push(alias);
      return route.fulfill({ status: 201, json: { data: alias } });
    }
    if (call === 'DELETE /active-aliases/id-1') return route.fulfill({ status: 204 });
    return route.fulfill({ status: 404 });
  });
  return fake;
}

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

async function setUpVault(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null });
  await send(popup, 'SET_PERSONAL_DATA', { email: REAL_EMAIL });
  await send(popup, 'SET_POLICY', {
    scope: { kind: 'global' },
    fieldType: 'email',
    action: 'alias',
  });
  return popup;
}

async function openSite(context: BrowserContext, setup: Page, origin: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(origin);
  await expect.poll(() => send(setup, 'GET_ORIGIN_STATE', { origin })).not.toBeNull();
  return page;
}

async function openPopupFor(context: BrowserContext, extensionId: string, origin: string) {
  const popup = await context.newPage();
  await popup.addInitScript((target) => {
    const { tabs } = (globalThis as unknown as ChromeApi).chrome;
    const query = tabs.query.bind(tabs);
    // The newest tab of the site: the one the test just opened.
    tabs.query = async () =>
      (await query({})).filter((tab) => tab.url?.startsWith(target)).slice(-1);
  }, origin);
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  return popup;
}

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('email-signup.html');
});
test.afterAll(async () => {
  await site.close();
});

test('connect when needed, one alias per site, created only by the click, then disabled', async ({
  context,
  extensionId,
}) => {
  const addy = await fakeAddy(context);
  const setup = await setUpVault(context, extensionId);
  const page = await openSite(context, setup, site.origin);
  const field = page.locator('#email');

  const popup = await openPopupFor(context, extensionId, site.origin);
  const connect = popup.getByTestId('alias-connect');
  await expect(connect.getByRole('link', { name: 'Create a free account' })).toBeVisible();
  await expect(connect).toContainText('username subdomain');
  await expect(connect).toContainText('mark forwarded e-mails as spam');
  await expect(connect).toContainText('only one free account');
  expect(addy.calls).toEqual([]);

  await connect.getByPlaceholder('addy.io API key').fill(KEY);
  await connect.getByRole('button', { name: 'Connect addy.io' }).click();
  await expect(popup.getByText('filling creates one')).toBeVisible();
  expect(addy.calls).toEqual(['GET /account-details', 'GET /domain-options']);
  await expect(field).toHaveValue('');

  await popup.getByRole('button', { name: FILL_BUTTON }).dblclick();
  await expect(field).toHaveValue(ALIAS);
  expect(addy.calls.filter((call) => call === 'POST /aliases')).toHaveLength(1);

  // A later visit reuses it without a click or a request.
  addy.calls.length = 0;
  const again = await openSite(context, setup, site.origin);
  await expect(again.locator('#email')).toHaveValue(ALIAS);
  expect(addy.calls).toEqual([]);

  const dashboard = await context.newPage();
  dashboard.on('dialog', (dialog) => dialog.accept());
  await dashboard.goto(`chrome-extension://${extensionId}/options.html`);
  const card = dashboard.getByRole('article').filter({ hasText: site.origin });
  await card.getByText('Details').click();
  const row = card.getByTestId('site-alias');
  await expect(row).toContainText(ALIAS);
  await row.getByRole('button', { name: 'Disable alias' }).click();
  await expect(row).toContainText('disabled');
  expect(addy.calls).toEqual(['DELETE /active-aliases/id-1']);

  const after = await openSite(context, setup, site.origin);
  await expect(after.locator('#email')).toHaveValue('');
});

test('a failure never fills the real e-mail in its place', async ({ context, extensionId }) => {
  const addy = await fakeAddy(context);
  const setup = await setUpVault(context, extensionId);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Settings' }).click();
  const connect = options.getByTestId('alias-connect');

  await connect.getByPlaceholder('addy.io API key').fill('wrong-key');
  await connect.getByRole('button', { name: 'Connect addy.io' }).click();
  await expect(connect).toContainText('rejected the API key');
  await connect.getByPlaceholder('addy.io API key').fill(KEY);
  await connect.getByRole('button', { name: 'Connect addy.io' }).click();
  await expect(connect).toContainText('@fulana.anonaddy.me');
  await expect(connect).toContainText('mark forwarded e-mails as spam');

  const page = await openSite(context, setup, site.origin);
  const popup = await openPopupFor(context, extensionId, site.origin);
  addy.offline = true;
  await popup.getByRole('button', { name: FILL_BUTTON }).click();
  await expect(popup.getByText('Could not reach addy.io')).toBeVisible();
  await expect(page.locator('#email')).toHaveValue('');
});
