// Two vaults created separately, in two browser profiles, joined from the
// Dashboard through a real backup file (ADR-024).

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type BrowserContext, chromium, type Page } from '@playwright/test';
import { acceptConsent, expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data?: unknown }> };
    storage: { local: { get: (k: null) => Promise<Record<string, unknown>> } };
  };
};

const PASSPHRASE = 'correct horse battery staple';
const FILE_PASSPHRASE = 'backup passphrase 123';

// Two sites: both vaults use one, only the first vault knows the other.
let shared: FixtureServer;
let onlyFirst: FixtureServer;
test.beforeAll(async () => {
  shared = await startFixtureServer('submission.html');
  onlyFirst = await startFixtureServer('submission.html');
});
test.afterAll(async () => {
  await shared.close();
  await onlyFirst.close();
});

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

async function setUp(context: BrowserContext, extensionId: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await page.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(page.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(page, 'SET_APP_SETTINGS', { autoLockSeconds: null });
  await send(page, 'SET_POLICY', {
    scope: { kind: 'global' },
    fieldType: 'email',
    action: 'synthetic',
  });
  return page;
}

/** The fake e-mail the site is handed. */
async function visit(context: BrowserContext, site: FixtureServer): Promise<string> {
  const page = await context.newPage();
  await page.goto(site.origin);
  await expect(page.locator('[name=email]')).not.toHaveValue('');
  const value = await page.locator('[name=email]').inputValue();
  await page.close();
  return value;
}

const saveLogin = (page: Page, origin: string, password: string) =>
  send(page, 'SAVE_CREDENTIAL', {
    origin,
    credential: { kind: 'password', username: 'me', password },
  });

async function dashboard(context: BrowserContext, extensionId: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  return page;
}

async function exportFile(context: BrowserContext, extensionId: string): Promise<string> {
  const page = await dashboard(context, extensionId);
  await page.getByPlaceholder('Choose a backup passphrase').fill(FILE_PASSPHRASE);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'formmask-backup-')), 'backup.json');
  await download.saveAs(file);
  await page.close();
  return file;
}

async function preview(page: Page, file: string, passphrase = FILE_PASSPHRASE): Promise<void> {
  await page.getByLabel('Backup file to import').setInputFiles(file);
  await page.getByPlaceholder('Passphrase of that backup').fill(passphrase);
  await page.getByRole('button', { name: 'Preview import' }).click();
}

// Sends from the extension's content script on `page`: its isolated world.
async function sendFromContentScript(page: Page, messages: unknown[]): Promise<unknown[]> {
  const cdp = await page.context().newCDPSession(page);
  const worlds: number[] = [];
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.auxData?.type === 'isolated') worlds.push(context.id);
  });
  await cdp.send('Runtime.enable');
  for (const contextId of worlds) {
    const { result } = await cdp.send('Runtime.evaluate', {
      contextId,
      awaitPromise: true,
      returnByValue: true,
      expression: `globalThis.chrome?.runtime?.id
        ? Promise.all(${JSON.stringify(messages)}.map((m) => chrome.runtime.sendMessage(m)))
        : null`,
    });
    if (result.value) return result.value as unknown[];
  }
  throw new Error('content script world not found');
}

test('joins two separate vaults, resolves what differs and follows a deletion', async ({
  context: first,
  extensionId,
  extensionPath,
}) => {
  const second = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--host-resolver-rules=MAP app.addy.io ~NOTFOUND',
    ],
  });
  try {
    await acceptConsent(second);
    const a = await setUp(first, extensionId);
    await send(a, 'SET_PERSONAL_DATA', { firstName: 'First Name', phone: '+55 11 1111-1111' });
    await saveLogin(a, shared.origin, 'first-password');
    await saveLogin(a, onlyFirst.origin, 'other-password');
    const sharedFromFirst = await visit(first, shared);
    const onlyFromFirst = await visit(first, onlyFirst);
    const file = await exportFile(first, extensionId);

    const b = await setUp(second, extensionId);
    await send(b, 'SET_PERSONAL_DATA', { firstName: 'Second Name' });
    await saveLogin(b, shared.origin, 'second-password');
    const sharedFromSecond = await visit(second, shared);
    expect(sharedFromSecond).not.toBe(sharedFromFirst);
    const bad = path.join(path.dirname(file), 'bad.json');
    await writeFile(bad, '{"formatVersion":2}');
    const earlier = path.join(path.dirname(file), 'earlier.json');
    await writeFile(earlier, '{"formatVersion":1}');

    const page = await second.newPage();
    await page.goto(shared.origin);
    expect(
      await sendFromContentScript(page, [
        { type: 'GET_DIVERGENCES' },
        { type: 'REVEAL_DIVERGENCE', payload: { id: 'x' } },
        { type: 'RESOLVE_DIVERGENCES', payload: { ids: ['x'], use: 'other' } },
      ]),
    ).toEqual(Array(3).fill({ ok: false, error: 'NOT_ALLOWED' }));
    await page.close();

    const options = await dashboard(second, extensionId);
    const before = await storage(options);
    const list = options.getByTestId('import-preview');

    await preview(options, bad);
    await expect(options.getByText("doesn't look like a FormMask backup")).toBeVisible();
    await preview(options, earlier);
    await expect(options.getByText('made by an earlier version of FormMask')).toBeVisible();
    await preview(options, file, 'not the passphrase');
    await expect(options.getByText('Could not decrypt')).toBeVisible();
    await preview(options, file);
    await expect(list).toContainText(`Add: Login for ${onlyFirst.origin}`);
    await expect(list).toContainText(`To resolve: Login for ${shared.origin}`);
    await expect(list).not.toContainText('first-password');
    await list.getByRole('button', { name: 'Cancel' }).click();
    expect(await storage(options)).toBe(before);

    await preview(options, file);
    await list.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(options.getByText('Backup imported.')).toBeVisible();

    // What each site knows did not change.
    expect(await visit(second, onlyFirst)).toBe(onlyFromFirst);
    expect(await visit(second, shared)).toBe(sharedFromSecond);

    await options.getByRole('button', { name: /Resolve differences \(3\)/ }).click();
    const items = options.getByTestId('divergence');
    await expect(items).toHaveCount(3);
    await expect(options.getByText('first-password')).toHaveCount(0);
    const login = items.filter({ hasText: 'Login for' });
    await login.getByRole('button', { name: 'Show passwords' }).click();
    await expect(login).toContainText('first-password');
    await expect(login).toContainText('second-password');

    const questions: string[] = [];
    options.on('dialog', (dialog) => {
      questions.push(dialog.message());
      return dialog.accept();
    });
    await login.getByRole('button', { name: 'Use imported' }).click();
    await expect(items).toHaveCount(2);
    await options.getByRole('button', { name: "Keep all of this device's" }).click();
    await expect(options.getByText('Nothing to resolve.')).toBeVisible();
    expect(await send(b, 'GET_CREDENTIAL', { origin: shared.origin })).toEqual([
      { kind: 'password', username: 'me', password: 'first-password' },
    ]);
    expect(await send(b, 'GET_PERSONAL_DATA')).toEqual({
      firstName: 'Second Name',
      phone: '+55 11 1111-1111',
    });

    // The same file again: nothing to do, nothing doubled.
    await options.getByRole('button', { name: 'Backup', exact: true }).click();
    await preview(options, file);
    await expect(list).toContainText('Nothing in this file would change your vault.');
    const undo = options.getByTestId('undo-action');
    await expect(undo).toContainText("Kept this device's value: ");

    await send(a, 'DELETE_CREDENTIAL', {
      origin: onlyFirst.origin,
      kind: 'password',
      username: 'me',
    });
    await preview(options, await exportFile(first, extensionId));
    await expect(list).toContainText(`Remove: Login for ${onlyFirst.origin}`);
    await list.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(list).toHaveCount(0);
    expect(await send(b, 'GET_CREDENTIAL', { origin: onlyFirst.origin })).toEqual([]);

    const removal = `remove Login for ${onlyFirst.origin} (me)`;
    await expect(undo).toContainText('Import of a backup file: ');
    await expect(undo).toContainText(removal);
    await options.getByRole('button', { name: 'Undo last merge' }).click();
    await expect(options.getByText('Last merge undone.')).toBeVisible();
    expect(questions.at(-1)).toContain(removal);
    await expect(undo).toHaveCount(0);
  } finally {
    await second.close();
  }
});
