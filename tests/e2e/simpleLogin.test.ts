// Choosing SimpleLogin in the interface against the real build, with SimpleLogin
// faked at the network. A copy of the build holds the host permissions
// Playwright cannot click to grant ('activeTab' for the popup, app.simplelogin.io
// on connect); app.addy.io stays optional and ungranted.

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

const KEY = 'sl_test_fake_key_123';
const REAL_EMAIL = 'fulana.real@mail.example';
const ALIAS = 'quiet_river_42@aleeas.example';

test.use({
  // biome-ignore lint/correctness/noEmptyPattern: required by Playwright
  extensionPath: async ({}, use) => {
    const copy = await mkdtemp(path.join(tmpdir(), 'formmask-e2e-'));
    await cp(path.join(import.meta.dirname, '../../.output/chrome-mv3'), copy, { recursive: true });
    const manifestPath = path.join(copy, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
    manifest.optional_host_permissions = ['https://app.addy.io/*'];
    manifest.host_permissions = ['http://127.0.0.1/*', 'https://app.simplelogin.io/*'];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await use(copy);
  },
});

interface FakeSimpleLogin {
  calls: string[];
}

async function fakeSimpleLogin(context: BrowserContext): Promise<FakeSimpleLogin> {
  const fake: FakeSimpleLogin = { calls: [] };
  let alias: { id: number; email: string; enabled: boolean; note: string | null } | null = null;
  await context.route('https://app.simplelogin.io/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const call = `${request.method()} ${pathname.replace('/api', '')}`;
    fake.calls.push(call);
    if (request.headers().authentication !== KEY) return route.fulfill({ status: 401 });
    if (call === 'GET /user_info') return route.fulfill({ json: { is_premium: false } });
    if (call === 'POST /v2/aliases') {
      return route.fulfill({ json: { aliases: alias ? [alias] : [] } });
    }
    if (call === 'POST /alias/random/new') {
      alias = { id: 7, email: ALIAS, enabled: true, note: request.postDataJSON().note };
      return route.fulfill({ status: 201, json: alias });
    }
    if (call === 'GET /aliases/7' && alias) return route.fulfill({ json: alias });
    if (call === 'POST /aliases/7/toggle' && alias) {
      alias.enabled = !alias.enabled;
      return route.fulfill({ json: { enabled: alias.enabled } });
    }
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

test('pick SimpleLogin, connect it, fill one alias per site, then disable it', async ({
  context,
  extensionId,
}) => {
  const simpleLogin = await fakeSimpleLogin(context);
  const setup = await setUpVault(context, extensionId);
  const page = await openSite(context, setup, site.origin);
  const field = page.locator('#email');

  const popup = await openPopupFor(context, extensionId, site.origin);
  const connect = popup.getByTestId('alias-connect');
  await expect(connect.getByRole('radio', { name: 'addy.io' })).toBeChecked();
  await connect.getByRole('radio', { name: 'SimpleLogin', exact: true }).check({ force: true });
  await expect(connect.getByRole('radio', { name: 'SimpleLogin', exact: true })).toBeChecked();

  await expect(connect.getByRole('link', { name: 'Create a free account' })).toHaveAttribute(
    'href',
    'https://app.simplelogin.io/auth/register',
  );
  await expect(connect.getByRole('link', { name: 'create an API key' })).toHaveAttribute(
    'href',
    'https://app.simplelogin.io/dashboard/api_key',
  );
  await expect(connect).toContainText('free plan stops at 10 aliases');
  await expect(connect).not.toContainText('username subdomain');
  await expect(connect.getByTestId('alias-authorised')).toContainText('app.simplelogin.io');
  expect(simpleLogin.calls).toEqual([]);

  await connect.getByPlaceholder('SimpleLogin API key').fill('wrong-key');
  await connect.getByRole('button', { name: 'Connect SimpleLogin' }).click();
  await expect(connect).toContainText('rejected the API key');
  await connect.getByPlaceholder('SimpleLogin API key').fill(KEY);
  await connect.getByRole('button', { name: 'Connect SimpleLogin' }).click();
  await expect(popup.getByText('filling creates one in your SimpleLogin account')).toBeVisible();
  await expect(field).toHaveValue('');

  await popup.getByRole('button', { name: FILL_BUTTON }).dblclick();
  await expect(field).toHaveValue(ALIAS);
  expect(simpleLogin.calls.filter((call) => call === 'POST /alias/random/new')).toHaveLength(1);

  const dashboard = await context.newPage();
  dashboard.on('dialog', (dialog) => dialog.accept());
  await dashboard.goto(`chrome-extension://${extensionId}/options.html`);
  const card = dashboard.getByRole('article').filter({ hasText: site.origin });
  await card.getByText('Details').click();
  const row = card.getByTestId('site-alias');
  await expect(row).toContainText(ALIAS);
  await expect(row).toContainText('SimpleLogin');
  simpleLogin.calls.length = 0;
  await row.getByRole('button', { name: 'Disable alias' }).click();
  await expect(row).toContainText('disabled');
  expect(simpleLogin.calls).toEqual(['GET /aliases/7', 'POST /aliases/7/toggle']);

  const after = await openSite(context, setup, site.origin);
  await expect(after.locator('#email')).toHaveValue('');
});

test('a key typed for one service is cleared when the other is picked', async ({
  context,
  extensionId,
}) => {
  const simpleLogin = await fakeSimpleLogin(context);
  await setUpVault(context, extensionId);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Settings' }).click();
  const connect = options.getByTestId('alias-connect');

  await connect.getByRole('radio', { name: 'SimpleLogin', exact: true }).check({ force: true });
  await connect.getByPlaceholder('SimpleLogin API key').fill(KEY);
  await connect.getByRole('radio', { name: 'addy.io' }).check({ force: true });
  await expect(connect.getByPlaceholder('addy.io API key')).toHaveValue('');
  await connect.getByRole('radio', { name: 'SimpleLogin', exact: true }).check({ force: true });
  await expect(connect.getByPlaceholder('SimpleLogin API key')).toHaveValue('');
  expect(simpleLogin.calls).toEqual([]);
});

test('picking another service says it disconnects the connected one first', async ({
  context,
  extensionId,
}) => {
  const simpleLogin = await fakeSimpleLogin(context);
  await setUpVault(context, extensionId);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Settings' }).click();
  const connect = options.getByTestId('alias-connect');

  await connect.getByRole('radio', { name: 'SimpleLogin', exact: true }).check({ force: true });
  await connect.getByPlaceholder('SimpleLogin API key').fill(KEY);
  await connect.getByRole('button', { name: 'Connect SimpleLogin' }).click();
  await expect(connect.getByRole('button', { name: 'Disconnect SimpleLogin' })).toBeVisible();
  await expect(connect).toContainText('free plan');
  expect(simpleLogin.calls).toEqual(['GET /user_info']);

  await connect.getByRole('radio', { name: 'addy.io' }).check({ force: true });
  await expect(connect.getByTestId('alias-switch-note')).toContainText(
    'Connecting addy.io disconnects SimpleLogin first',
  );
  await expect(
    connect.getByRole('button', { name: 'Authorise access to app.addy.io' }),
  ).toBeVisible();
  await expect(connect.getByRole('button', { name: 'Disconnect SimpleLogin' })).toBeHidden();

  await connect.getByRole('radio', { name: 'SimpleLogin', exact: true }).check({ force: true });
  await expect(connect.getByRole('button', { name: 'Disconnect SimpleLogin' })).toBeVisible();
  expect(simpleLogin.calls).toEqual(['GET /user_info']);
});
