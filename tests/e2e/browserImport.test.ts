// Importing the password export of a browser from the Dashboard's Backup tab.

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { MAX_CSV_BYTES } from '../../shared/browserCsv';
import { expect, test } from './fixtures/extension';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data?: unknown }> };
    storage: { local: { get: (k: null) => Promise<Record<string, unknown>> } };
  };
};

const PASSPHRASE = 'correct horse battery staple';

const SHOP = 'https://shop.example';
const BANK = 'https://bank.example';
const NEWS = 'https://news.example';

const CHROMIUM = [
  'name,url,username,password,note',
  'shop,https://shop.example/login,ana,new-password,',
  'news,https://news.example/,bob,bob-password,',
  'bank,https://bank.example/,carol,same-password,',
  'app,android://c2hh@com.example.app/,dave,app-password,',
  'empty,https://empty.example/,erin,,',
].join('\n');

const FIREFOX = [
  '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"',
  '"https://fox.example","zed","fox-password","","https://fox.example","{1}","1","2","1700000000000"',
].join('\n');

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

const storage = (page: Page) =>
  page.evaluate(async () =>
    JSON.stringify(await (globalThis as unknown as ChromeApi).chrome.storage.local.get(null)),
  );

async function setUp(page: Page, extensionId: string): Promise<void> {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await page.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(page.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(page, 'SET_APP_SETTINGS', { autoLockSeconds: null });
}

const saveLogin = (page: Page, origin: string, username: string, password: string) =>
  send(page, 'SAVE_CREDENTIAL', { origin, credential: { kind: 'password', username, password } });

async function csvFile(name: string, text: string): Promise<string> {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'formmask-csv-')), name);
  await writeFile(file, text);
  return file;
}

async function dashboard(page: Page, extensionId: string): Promise<void> {
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
}

const choose = (page: Page, file: string) =>
  page.getByLabel('Password file from a browser').setInputFiles(file);

test('previews, imports, undoes and settles a difference from a Chromium file', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await setUp(popup, extensionId);
  await saveLogin(popup, SHOP, 'ana', 'old-password');
  await saveLogin(popup, BANK, 'carol', 'same-password');

  const options = await context.newPage();
  await dashboard(options, extensionId);
  await expect(options.getByText('Import passwords from a browser')).toBeVisible();
  await expect(options.getByText('Export passwords').first()).toBeVisible();
  const preview = options.getByTestId('browser-import-preview');
  const done = options.getByTestId('browser-import-done');
  const error = options.getByText('This file is not a password export');

  await choose(options, await csvFile('wrong.csv', 'a,b\n1,2\n'));
  await expect(error).toBeVisible();
  await expect(preview).toHaveCount(0);

  await choose(options, await csvFile('big.csv', 'x'.repeat(MAX_CSV_BYTES + 1)));
  await expect(options.getByText('This file is too large to import.')).toBeVisible();
  await expect(error).toHaveCount(0);

  const before = await storage(options);
  const file = await csvFile('chromium.csv', CHROMIUM);
  await choose(options, file);
  await expect(preview).toContainText('1 new, 1 different, 1 already saved, 2 skipped.');
  await expect(preview).toContainText(`New: ${NEWS} · bob`);
  await expect(preview).toContainText(`Different: ${SHOP} · ana`);
  await expect(preview).toContainText('Row 5 · android://com.example.app: Not a website');
  await expect(preview).toContainText('Row 6 · https://empty.example: No password saved');
  await expect(preview).not.toContainText('bob-password');
  await expect(preview).not.toContainText('new-password');
  await preview.getByRole('button', { name: 'Cancel' }).click();
  await expect(preview).toHaveCount(0);
  expect(await storage(options)).toBe(before);

  await choose(options, file);
  await preview.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(options.getByText('Passwords imported.')).toBeVisible();
  await expect(done).toContainText('1 login added.');
  await expect(done).toContainText('1 login differs from what you had and waits under Resolve');
  await expect(done).toContainText('every password in plain text');
  await expect(done).toContainText('Notes saved with your passwords are not imported');
  await expect(done).toContainText('Delete it now');
  await expect(preview).toHaveCount(0);
  await expect(options.getByRole('button', { name: /Resolve differences \(1\)/ })).toBeVisible();
  const undo = options.getByTestId('undo-action');
  await expect(undo).toContainText('Import of browser passwords: ');

  expect(await send(popup, 'GET_CREDENTIAL', { origin: NEWS })).toEqual([
    { kind: 'password', username: 'bob', password: 'bob-password' },
  ]);
  expect(await send(popup, 'GET_CREDENTIAL', { origin: SHOP })).toEqual([
    { kind: 'password', username: 'ana', password: 'old-password' },
  ]);
  await options.getByRole('button', { name: 'Who knows what' }).click();
  const site = options.getByTestId('login-site').filter({ hasText: NEWS });
  await site.getByText('Details').click();
  await expect(site.getByTestId('saved-login')).toContainText('bob');
  await options.getByRole('button', { name: 'Backup', exact: true }).click();

  const questions: string[] = [];
  options.on('dialog', (dialog) => {
    questions.push(dialog.message());
    return dialog.accept();
  });
  await options.getByRole('button', { name: 'Undo last merge' }).click();
  await expect(options.getByText('Last merge undone.')).toBeVisible();
  expect(questions.at(-1)).toContain('Import of browser passwords');
  expect(await send(popup, 'GET_CREDENTIAL', { origin: NEWS })).toEqual([]);
  await expect(options.getByRole('button', { name: /Resolve differences/ })).toHaveCount(0);
  await expect(undo).toHaveCount(0);

  await choose(options, file);
  await preview.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(done).toContainText('1 login added.');
  await choose(options, file);
  await expect(preview).toContainText('0 new, 0 different, 3 already saved, 2 skipped.');
  await expect(preview).toContainText('Nothing in this file would change your vault.');
  await preview.getByRole('button', { name: 'Close' }).click();

  await options.getByRole('button', { name: /Resolve differences \(1\)/ }).click();
  const items = options.getByTestId('divergence');
  await expect(items).toHaveCount(1);
  await expect(items).toContainText(`Login for ${SHOP}`);
  await items.getByRole('button', { name: 'Use imported' }).click();
  await expect(options.getByText('Nothing to resolve.')).toBeVisible();
  expect(await send(popup, 'GET_CREDENTIAL', { origin: SHOP })).toEqual([
    { kind: 'password', username: 'ana', password: 'new-password' },
  ]);
});

test('shows the imported logins when the tab is left before the import answers', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await setUp(popup, extensionId);

  const options = await context.newPage();
  await dashboard(options, extensionId);
  await options.evaluate(() => {
    const page = globalThis as unknown as ChromeApi & { release: () => void };
    const held = new Promise<void>((resolve) => {
      page.release = resolve;
    });
    const send = page.chrome.runtime.sendMessage.bind(page.chrome.runtime);
    page.chrome.runtime.sendMessage = async (message) => {
      if ((message as { type: string }).type === 'IMPORT_BROWSER_CSV') await held;
      return send(message);
    };
  });
  await choose(options, await csvFile('chromium.csv', CHROMIUM));
  await options
    .getByTestId('browser-import-preview')
    .getByRole('button', { name: 'Import', exact: true })
    .click();
  await options.getByRole('button', { name: 'Who knows what' }).click();
  const site = options.getByTestId('login-site').filter({ hasText: NEWS });
  await expect(site).toHaveCount(0);

  await options.evaluate(() => (globalThis as unknown as { release: () => void }).release());
  await expect(options.getByText('Passwords imported.')).toBeVisible();
  await expect(site).toBeVisible();
});

test('imports a Firefox file and says when nothing would change', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await setUp(popup, extensionId);

  const options = await context.newPage();
  await dashboard(options, extensionId);
  const preview = options.getByTestId('browser-import-preview');
  const done = options.getByTestId('browser-import-done');
  const file = await csvFile('logins.csv', FIREFOX);

  await choose(options, file);
  await expect(preview).toContainText('1 new, 0 different, 0 already saved, 0 skipped.');
  await expect(preview).toContainText('New: https://fox.example · zed');
  await preview.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(done).toContainText('1 login added.');
  expect(await send(popup, 'GET_CREDENTIAL', { origin: 'https://fox.example' })).toEqual([
    { kind: 'password', username: 'zed', password: 'fox-password' },
  ]);
  await done.getByRole('button', { name: 'Done' }).click();
  await expect(done).toHaveCount(0);

  await choose(options, file);
  await expect(preview).toContainText('Nothing in this file would change your vault.');
  await expect(preview).toContainText('1 already saved');
  await expect(preview.getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
  await preview.getByRole('button', { name: 'Close' }).click();
  await expect(preview).toHaveCount(0);
});
