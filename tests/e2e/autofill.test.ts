// Autofill against the real build in a real browser: hidden fields are never
// written, a real value waits for a click unless the user opted in, and the
// Privacy Ledger only claims what reached the page.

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

interface LedgerEntry {
  disclosedFields: Record<string, string>;
  deniedFields: string[];
}

const REAL_NAME = 'Fulana Real';

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

// name is real, email and phone synthetic: the mixed form.
async function setUpVault(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null });
  await send(popup, 'SET_PERSONAL_DATA', { firstName: REAL_NAME, nationalId: '52998224725' });
  for (const [fieldType, action] of [
    ['firstName', 'real'],
    ['lastName', 'real'],
    ['email', 'synthetic'],
    ['phone', 'synthetic'],
    ['nationalId', 'real'],
  ]) {
    await send(popup, 'SET_POLICY', { scope: { kind: 'global' }, fieldType, action });
  }
  return popup;
}

function values(page: Page, selector: string): Promise<Record<string, string>> {
  return page.$$eval(selector, (elements) =>
    Object.fromEntries(
      (elements as HTMLInputElement[]).map((el) => [
        el.dataset.visible ?? el.dataset.hidden ?? el.name,
        el.value,
      ]),
    ),
  );
}

// Detection is recorded only after the automatic fill has finished.
async function openFixture(
  context: BrowserContext,
  popup: Page,
  origin: string,
  height = 720,
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height });
  await page.goto(origin);
  await expect.poll(() => send(popup, 'GET_ORIGIN_STATE', { origin })).not.toBeNull();
  return page;
}

async function expectHiddenEmpty(page: Page, count = 52): Promise<void> {
  const hidden = await values(page, '[data-hidden]');
  expect(Object.keys(hidden)).toHaveLength(count);
  expect(Object.entries(hidden).filter(([, value]) => value !== '')).toEqual([]);
}

async function ledger(popup: Page): Promise<LedgerEntry[]> {
  return ((await send(popup, 'GET_ALL_EXPOSURE')) as { entries: LedgerEntry[] }).entries;
}

// Pages that each need their own document. `onLoad` is what the toggle fills
// without scrolling; `onClick` is what Submit fills, scrolling if it has to.
const PAGE_CASES = [
  { fixture: 'revealed-on-input.html', hidden: 1, onLoad: ['email'], onClick: ['email'] },
  { fixture: 'scroll-locked-body.html', hidden: 1, onLoad: ['email'], onClick: ['email'] },
  { fixture: 'scroll-locked-html.html', hidden: 1, onLoad: ['email'], onClick: ['email'] },
  { fixture: 'zero-size-body.html', hidden: 1, onLoad: [], onClick: [] },
  { fixture: 'scrolling-body.html', hidden: 0, onLoad: [], onClick: ['name'] },
  { fixture: 'modal.html', hidden: 0, onLoad: ['email'], onClick: ['email', 'name'] },
  { fixture: 'clobbered-hidden.html', hidden: 1, onLoad: [], onClick: [] },
  { fixture: 'clobbered-zero-size.html', hidden: 1, onLoad: [], onClick: [] },
  { fixture: 'clobbered-clip-path.html', hidden: 1, onLoad: [], onClick: [] },
  { fixture: 'clobbered-visible.html', hidden: 0, onLoad: ['name'], onClick: ['name'] },
];

// Visible without scrolling in a tall window; the rest only after a click.
const ON_SCREEN = [
  'name',
  'name-in-slot',
  'name-in-rounded-clip',
  'name-in-paint-containment',
  'name-pill',
];
const SCROLL_ONLY = ['name-in-scroller', 'name-scrolled-sideways'];

async function clickSubmit(
  context: BrowserContext,
  extensionId: string,
  origin: string,
): Promise<void> {
  const popup = await context.newPage();
  await popup.addInitScript((target) => {
    const { tabs } = (globalThis as unknown as ChromeApi).chrome;
    const query = tabs.query.bind(tabs);
    tabs.query = async () => (await query({})).filter((tab) => tab.url?.startsWith(target));
  }, origin);
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByRole('button', { name: FILL_BUTTON }).first().click();
}

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('hidden-fields.html');
});
test.afterAll(async () => {
  await site.close();
});

test('on load, visible fields get fake values while the real one waits for a click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, popup, site.origin);

  const visible = await values(page, '[data-visible]');
  expect(visible.email).not.toBe('');
  expect(visible['email-below-fold']).toBe('');
  expect(visible.phone).not.toBe('');
  expect(visible.name).toBe('');
  expect(visible['name-in-scroller']).toBe('');
  await expectHiddenEmpty(page);
  expect(await values(page, '[data-sensitive]')).toEqual({ cpf: '' });
  expect(await ledger(popup)).toMatchObject([
    { disclosedFields: { email: 'synthetic', phone: 'synthetic' }, deniedFields: [] },
  ]);
  expect((await ledger(popup))[0]?.disclosedFields).not.toHaveProperty('firstName');
});

test('the opt-in toggle fills real data on load, but never hidden fields or the national ID', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Settings' }).click();
  const toggle = options.getByLabel('Fill real data automatically');
  await expect(toggle).not.toBeChecked();
  await options.getByText('Fill real data automatically').click();
  await expect(toggle).toBeChecked();

  const page = await openFixture(context, popup, site.origin, 2500);

  const visible = await values(page, '[data-visible]');
  for (const field of ON_SCREEN) expect(visible[field], field).toBe(REAL_NAME);
  for (const field of SCROLL_ONLY) expect(visible[field], field).toBe('');
  expect(visible['email-below-fold']).toBe('');
  await expectHiddenEmpty(page);
  expect(await values(page, '[data-sensitive]')).toEqual({ cpf: '' });
  expect((await ledger(popup))[0]?.disclosedFields).toMatchObject({ firstName: 'real' });
});

test.describe('after a click in the popup', () => {
  // The popup needs the clicked tab's URL, which Chrome grants through
  // 'activeTab' on a toolbar click that Playwright cannot perform. A copy of
  // the build with a host permission stands in for that grant.
  test.use({
    // biome-ignore lint/correctness/noEmptyPattern: required by Playwright
    extensionPath: async ({}, use) => {
      const copy = await mkdtemp(path.join(tmpdir(), 'formmask-e2e-'));
      await cp(path.join(import.meta.dirname, '../../.output/chrome-mv3'), copy, {
        recursive: true,
      });
      const manifestPath = path.join(copy, 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
      manifest.host_permissions = ['http://127.0.0.1/*'];
      await writeFile(manifestPath, JSON.stringify(manifest));
      await use(copy);
    },
  });

  test('Submit fills the real value into visible fields only', async ({ context, extensionId }) => {
    const setup = await setUpVault(context, extensionId);
    const page = await openFixture(context, setup, site.origin);
    expect((await values(page, '[data-visible]')).name).toBe('');

    await clickSubmit(context, extensionId, site.origin);

    await expect(page.locator('[data-visible="name"]')).toHaveValue(REAL_NAME);
    for (const field of [...ON_SCREEN, ...SCROLL_ONLY]) {
      await expect(page.locator(`[data-visible="${field}"]`)).toHaveValue(REAL_NAME);
    }
    await expectHiddenEmpty(page);
    await expect
      .poll(async () => (await ledger(setup)).at(-1)?.disclosedFields)
      .toMatchObject({ firstName: 'real' });
  });

  for (const { fixture, hidden, onClick } of PAGE_CASES) {
    test(`Submit on ${fixture} fills only what can be seen`, async ({ context, extensionId }) => {
      const setup = await setUpVault(context, extensionId);
      const server = await startFixtureServer(fixture);
      try {
        const page = await openFixture(context, setup, server.origin);
        const before = (await ledger(setup)).length;
        await clickSubmit(context, extensionId, server.origin);
        await expect.poll(async () => (await ledger(setup)).length).toBeGreaterThan(before);
        await expectHiddenEmpty(page, hidden);
        const visible = await values(page, '[data-visible]');
        expect(Object.keys(visible).filter((key) => visible[key] !== '')).toEqual(onClick);
      } finally {
        await server.close();
      }
    });
  }
});

for (const { fixture, hidden, onLoad } of PAGE_CASES) {
  test(`with the toggle on, ${fixture} fills only what can be seen`, async ({
    context,
    extensionId,
  }) => {
    const popup = await setUpVault(context, extensionId);
    await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null, autoFillReal: true });
    const server = await startFixtureServer(fixture);
    try {
      const page = await openFixture(context, popup, server.origin);
      await expectHiddenEmpty(page, hidden);
      const visible = await values(page, '[data-visible]');
      expect(Object.keys(visible).filter((key) => visible[key] !== '')).toEqual(onLoad);
    } finally {
      await server.close();
    }
  });
}

test('a field revealed after the load fill stays empty', async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null, autoFillReal: true });
  const server = await startFixtureServer('revealed-later.html');
  try {
    const page = await openFixture(context, popup, server.origin);
    const field = page.locator('input[name=name]');
    await field.evaluate((el) => el.removeAttribute('style'));
    await expect(field).toBeVisible();
    await expect(field).toHaveValue('');
  } finally {
    await server.close();
  }
});
