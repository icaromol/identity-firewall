// The popup lists what will be and what was filled, and a sent form is recorded
// by label and time -- no value is ever persisted.

import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
    tabs: { query: (q: object) => Promise<{ url?: string }[]> };
    storage: { local: { get: (k: null) => Promise<object> } };
  };
};

interface Submission {
  at: number;
  fields: { label: string; filledByExtension: boolean }[];
}

const PASSPHRASE = 'correct horse battery staple';
const REAL_NAME = 'Fulana Real';
const TYPED = ['typed-message-qwerty', 'typed-password-asdfgh'];

// The popup needs the site tab's URL, granted by 'activeTab' on a toolbar click
// that Playwright cannot perform; a host permission stands in for it.
test.use({
  // biome-ignore lint/correctness/noEmptyPattern: required by Playwright
  extensionPath: async ({}, use) => {
    const copy = await mkdtemp(path.join(tmpdir(), 'idfw-e2e-'));
    await cp(path.join(import.meta.dirname, '../../.output/chrome-mv3'), copy, { recursive: true });
    const manifestPath = path.join(copy, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
    manifest.host_permissions = ['http://127.0.0.1/*'];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await use(copy);
  },
});

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('submission.html');
});
test.afterAll(async () => {
  await site.close();
});

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

async function setUp(context: BrowserContext, extensionId: string) {
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extensionId}/popup.html`);
  await setup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await setup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(setup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  // The log is on so the leak check below also covers what it records.
  await send(setup, 'SET_APP_SETTINGS', { autoLockSeconds: null, logLevel: 'debug' });
  await send(setup, 'SET_PERSONAL_DATA', { firstName: REAL_NAME });
  for (const [fieldType, action] of [
    ['firstName', 'real'],
    ['lastName', 'real'],
    ['email', 'synthetic'],
    ['phone', 'synthetic'],
  ]) {
    await send(setup, 'SET_POLICY', { scope: { kind: 'global' }, fieldType, action });
  }

  const page = await context.newPage();
  await page.goto(site.origin);
  await expect.poll(() => send(setup, 'GET_ORIGIN_STATE', { origin: site.origin })).not.toBeNull();
  return { setup, page };
}

async function openPopup(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.addInitScript((target) => {
    const { tabs } = (globalThis as unknown as ChromeApi).chrome;
    const query = tabs.query.bind(tabs);
    tabs.query = async () => (await query({})).filter((tab) => tab.url?.startsWith(target));
  }, site.origin);
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  return popup;
}

async function history(setup: Page): Promise<Submission[]> {
  return (await send(setup, 'GET_SUBMISSION_HISTORY', { origin: site.origin })) as Submission[];
}

async function fillByHandAndSend(page: Page): Promise<void> {
  await page.locator('[name=message]').fill(TYPED[0] as string);
  await page.locator('[name=pass]').fill(TYPED[1] as string);
  await page.locator('[name=pref]').check();
  await page.getByRole('button', { name: 'Send' }).click();
}

test('lists what will be and was filled, then records the sent labels and no value', async ({
  context,
  extensionId,
}) => {
  const { setup, page } = await setUp(context, extensionId);
  const popup = await openPopup(context, extensionId);

  // 2. Filled on load, without a click.
  const filled = popup.getByTestId('auto-filled').getByRole('listitem');
  await expect(filled).toHaveText(['Work email (synthetic)', 'Phone number (synthetic)']);

  // 1. Before the click: everything Submit will fill.
  const planned = popup.getByTestId('planned-fills').getByRole('listitem');
  await expect(planned).toHaveText([
    'Full name (real)',
    'Work email (synthetic)',
    'Phone number (synthetic)',
  ]);
  await expect(page.locator('[name=name]')).toHaveValue('');
  await popup.getByRole('button', { name: 'Submit' }).click();
  await expect(page.locator('[name=name]')).toHaveValue(REAL_NAME);

  // 3. The form is sent.
  const generated = [
    await page.locator('[name=email]').inputValue(),
    await page.locator('[name=phone]').inputValue(),
  ];
  const before = Date.now();
  await fillByHandAndSend(page);
  await expect.poll(async () => (await history(setup)).length).toBe(1);

  const [entry] = await history(setup);
  expect(entry?.at).toBeGreaterThanOrEqual(before);
  expect(entry?.fields).toEqual([
    { label: 'Full name', filledByExtension: true, dataType: 'firstName' },
    { label: 'Work email', filledByExtension: true, dataType: 'email' },
    { label: 'Phone number', filledByExtension: true, dataType: 'phone' },
    { label: 'Message', filledByExtension: false, dataType: null },
    { label: 'Secret word', filledByExtension: false, dataType: null },
    { label: 'Contact preference', filledByExtension: false, dataType: null },
  ]);

  const shown = await openPopup(context, extensionId);
  await expect(shown.getByTestId('sent-forms')).toContainText('Secret word (typed)');

  expect(await send(setup, 'GET_LOGS')).not.toEqual([]);
  const persisted = JSON.stringify([
    await history(setup),
    await send(setup, 'GET_LOGS'),
    await setup.evaluate(() => (globalThis as unknown as ChromeApi).chrome.storage.local.get(null)),
  ]);
  for (const value of [REAL_NAME, ...TYPED, ...generated, 'radio-value-xyz', 'Option-text-xyz']) {
    expect(value).not.toBe('');
    expect(persisted).not.toContain(value);
  }
});

test('a form sent while locked is written on unlock; the setting turns it off', async ({
  context,
  extensionId,
}) => {
  const { setup, page } = await setUp(context, extensionId);

  await send(setup, 'VAULT_LOCK');
  await fillByHandAndSend(page);
  // The content script's message is fire-and-forget: wait for it to be held.
  await expect
    .poll(() =>
      setup.evaluate(async () =>
        JSON.stringify(
          await (
            globalThis as unknown as {
              chrome: { storage: { session: { get: (k: null) => Promise<object> } } };
            }
          ).chrome.storage.session.get(null),
        ).includes('if_pending_submissions_v1'),
      ),
    )
    .toBe(true);
  await send(setup, 'VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  await expect.poll(async () => (await history(setup)).length).toBe(1);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Configuration' }).click();
  const toggle = options.getByLabel('Record which fields are sent');
  await expect(toggle).toBeChecked();
  await options.getByText('Record which fields are sent').click();
  await expect(toggle).not.toBeChecked();

  await page.getByRole('button', { name: 'Send' }).click();
  await page.waitForTimeout(1000);
  expect(await history(setup)).toHaveLength(1);
});

// A page of the same site (which already got a fill) with its own markup.
async function openWith(context: BrowserContext, body: string): Promise<Page> {
  const page = await context.newPage();
  const html = `<!doctype html><meta charset="utf-8">${body}
<script>document.addEventListener('submit', (e) => e.preventDefault())</script>`;
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  );
  await page.goto(site.origin);
  return page;
}

const submit = (page: Page, id: string) =>
  page.evaluate(
    (formId) => (document.getElementById(formId) as HTMLFormElement).requestSubmit(),
    id,
  );

async function sentLabels(setup: Page, count: number): Promise<string[][]> {
  await expect.poll(async () => (await history(setup)).length).toBe(count);
  return (await history(setup)).map((entry) => entry.fields.map((field) => field.label));
}

test('values a site echoes into labels stay out of the history', async ({
  context,
  extensionId,
}) => {
  const { setup, page: first } = await setUp(context, extensionId);
  await first.close();

  // Same page: step 2 is created after step 1 was sent.
  const wizard = await openWith(
    context,
    `<form id="a"><label>Contact <input name="q1"></label><label>Nickname <input name="q2"></label></form>
<div id="next"></div>
<script>
  document.getElementById('a').addEventListener('submit', (event) => {
    const [contact, nick] = [...event.target.elements].map((el) => el.value);
    document.getElementById('next').innerHTML =
      '<form id="b"><label>Enter the code sent to ' + contact + ' <input name="code"></label>' +
      '<label>Welcome, ' + nick + ' <input name="q3"></label></form>';
  });
</script>`,
  );
  await wizard.locator('[name=q1]').fill('wizard-user@example.com');
  await wizard.locator('[name=q2]').fill('Zequinha Teste');
  await submit(wizard, 'a');
  await wizard.locator('[name=code]').fill('991823');
  await wizard.locator('[name=q3]').fill('z');
  await submit(wizard, 'b');
  expect(await sentLabels(setup, 2)).toEqual([
    ['Contact', 'Nickname'],
    ['Enter the code sent to …', '(label hidden)'],
  ]);
  await wizard.close();

  // Fresh page load: nothing in memory to compare with.
  const reloaded = await openWith(
    context,
    `<form id="b"><label>Enter the code sent to nextpage-user@example.com <input name="code"></label></form>`,
  );
  await reloaded.locator('[name=code]').fill('991823');
  await submit(reloaded, 'b');
  expect((await sentLabels(setup, 3))[2]).toEqual(['Enter the code sent to …']);

  // Forms created after the page load: a masked phone, a chosen option, a short value.
  await reloaded.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<form id="c"><input name="p" aria-label="Phone +551****4321" value="(11) 98765-4321">' +
        '<select name="s" aria-label="Selected: Sentinelandia"><option>Sentinelandia</option></select>' +
        '<input name="age" aria-label="Age: 42" value="42">' +
        '<input name="line" aria-label="Address line 2" value="x"></form>',
    );
  });
  await submit(reloaded, 'c');
  expect((await sentLabels(setup, 4))[3]).toEqual([
    'Phone …',
    '(label hidden)',
    '(label hidden)',
    'Address line 2',
  ]);

  // `at` is a timestamp and may contain any digits: only the fields are searched.
  const stored = JSON.stringify((await history(setup)).map((entry) => entry.fields));
  for (const value of [
    'wizard-user@example.com',
    'Zequinha',
    '991823',
    'nextpage-user@example.com',
    '4321',
    'Sentinelandia',
    '42',
  ]) {
    expect(stored).not.toContain(value);
  }
});

test('a saved login lists the fields it will fill before the click', async ({
  context,
  extensionId,
}) => {
  const { setup, page: first } = await setUp(context, extensionId);
  await first.close();
  await send(setup, 'SAVE_CREDENTIAL', {
    origin: site.origin,
    credential: { kind: 'password', username: 'login-user', password: 'login-pass-1' },
  });
  const page = await openWith(
    context,
    `<form><label>Usuario <input name="user" autocomplete="username"></label>
<label>Senha <input type="password" name="pw" autocomplete="current-password"></label></form>`,
  );
  await expect
    .poll(() =>
      send(setup, 'PREVIEW_CREDENTIAL_FILL', { origin: site.origin, username: 'login-user' }),
    )
    .toEqual(['Usuario', 'Senha']);

  const popup = await openPopup(context, extensionId);
  await expect(popup.getByTestId('login-fills').getByRole('listitem')).toHaveText([
    'Usuario',
    'Senha',
  ]);
  await expect(page.locator('[name=user]')).toHaveValue('');
  await popup.getByRole('button', { name: 'Fill', exact: true }).click();
  await expect(page.locator('[name=user]')).toHaveValue('login-user');
  await expect(page.locator('[name=pw]')).toHaveValue('login-pass-1');
});
