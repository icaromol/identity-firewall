// A radio or a checkbox is a choice the user makes: its value is never rewritten,
// whatever its name looks like.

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
  return popup;
}

const choices = (page: Page) =>
  page.$$eval('input[type=radio], input[type=checkbox]', (inputs) =>
    (inputs as HTMLInputElement[]).map((el) => `${el.value}:${el.checked}`),
  );

const UNTOUCHED = ['male:false', 'female:false', 'yes:false'];

let site: FixtureServer;

test.beforeAll(async () => {
  site = await startFixtureServer('choice-fields.html');
});

test.afterAll(async () => {
  await site.close();
});

test('a rule that fills on page load leaves radios and checkboxes alone', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  for (const fieldType of ['gender', 'email']) {
    await send(popup, 'SET_POLICY', { scope: { kind: 'global' }, fieldType, action: 'synthetic' });
  }

  const page = await context.newPage();
  await page.goto(site.origin);
  await expect(page.locator('input[type=email]')).toHaveValue(/@example\.invalid$/);

  expect(await choices(page)).toEqual(UNTOUCHED);
});

test.describe('after a click on Submit', () => {
  test.use({
    // Playwright cannot click the toolbar, so no activeTab grant: a copy of the
    // build gets the host permission instead.
    // biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructured fixture argument.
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

  test('the radio group is left to fill by hand', async ({ context, extensionId }) => {
    const setup = await setUpVault(context, extensionId);
    const page = await context.newPage();
    await page.goto(site.origin);
    await expect
      .poll(() => send(setup, 'GET_ORIGIN_STATE', { origin: site.origin }))
      .not.toBeNull();

    const popup = await context.newPage();
    await popup.addInitScript((target) => {
      const { tabs } = (globalThis as unknown as ChromeApi).chrome;
      const query = tabs.query.bind(tabs);
      tabs.query = async () => (await query({})).filter((tab) => tab.url?.startsWith(target));
    }, site.origin);
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.getByTestId('fill-by-hand')).toContainText('Gender');
    // The optional e-mail starts on Deny: picked so Submit has something to fill.
    await popup
      .getByRole('listitem')
      .filter({ hasText: 'E-mail' })
      .locator('select')
      .selectOption('synthetic');
    await popup.getByRole('button', { name: FILL_BUTTON }).first().click();
    await expect(page.locator('input[type=email]')).toHaveValue(/@example\.invalid$/);

    expect(await choices(page)).toEqual(UNTOUCHED);
  });
});
