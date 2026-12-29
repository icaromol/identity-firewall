// "Who has my data": types are recorded for typed and filled fields, the
// Dashboard sums them up by site and by type, and no value is ever persisted.

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
    storage: Record<'local' | 'session', { get: (k: null) => Promise<object> }>;
  };
};

const PASSPHRASE = 'correct horse battery staple';
const TYPED_EMAIL = 'typed.person@example.org';
const TYPED_PHONE = '+55 11 91234-5678';
const SEARCH = 'searched-words-zxcvb';

let typedSite: FixtureServer;
let filledSite: FixtureServer;
test.beforeAll(async () => {
  typedSite = await startFixtureServer('typed.html');
  filledSite = await startFixtureServer('submission.html');
});
test.afterAll(async () => {
  await typedSite.close();
  await filledSite.close();
});

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

interface Submission {
  origin: string;
  fields: { label: string; dataType?: string | null }[];
}

test('shows which sites have which data, typed or filled, and stores no value', async ({
  context,
  extensionId,
}) => {
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extensionId}/popup.html`);
  await setup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await setup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await setup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(setup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(setup, 'SET_APP_SETTINGS', { autoLockSeconds: null, logLevel: 'debug' });
  for (const [fieldType, action] of [
    ['firstName', 'deny'],
    ['lastName', 'deny'],
    ['email', 'synthetic'],
    ['phone', 'synthetic'],
  ]) {
    await send(setup, 'SET_POLICY', { scope: { kind: 'global' }, fieldType, action });
  }
  const exposure = async () =>
    (await send(setup, 'GET_ALL_EXPOSURE')) as { submissions: Submission[] };
  const history = async () => (await exposure()).submissions;

  // Nothing is filled here: no fields are set to be sent to it yet.
  for (const fieldType of ['email', 'phone']) {
    await send(setup, 'SET_POLICY', {
      scope: { kind: 'origin', origin: typedSite.origin },
      fieldType,
      action: 'ask',
    });
  }
  const typed = await context.newPage();
  await typed.goto(typedSite.origin);
  await typed.locator('[name=contact]').fill(TYPED_EMAIL);
  await typed.locator('[name=telefone]').fill(TYPED_PHONE);
  await typed.locator('[name=q]').fill(SEARCH);
  await typed.getByRole('button', { name: 'Send' }).click();
  await expect.poll(async () => (await history()).length).toBe(1);
  // D1: the types, and only the recognized fields.
  expect((await history())[0]?.fields.map((f) => [f.label, f.dataType])).toEqual([
    ['Your e-mail', 'email'],
    ['Your phone', 'phone'],
  ]);

  const filled = await context.newPage();
  await filled.goto(filledSite.origin);
  await expect(filled.locator('[name=email]')).not.toHaveValue('');
  await expect(filled.locator('[name=phone]')).not.toHaveValue('');
  const generated = [
    await filled.locator('[name=email]').inputValue(),
    await filled.locator('[name=phone]').inputValue(),
  ];
  // The name was denied, and the form is sent without it.
  await filled.getByRole('button', { name: 'Send' }).click();
  await expect.poll(async () => (await history()).length).toBe(2);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  // D2: overview.
  await expect(options.getByTestId('count-real')).toHaveText('1');
  await expect(options.getByTestId('count-fake')).toHaveText('1');
  await expect(options.getByTestId('count-denied')).toHaveText('1');

  // D4: by site, with answer, typed or filled, and dates; filter and search.
  const cards = options.getByTestId('exposure-site');
  await expect(cards).toHaveCount(2);
  const typedCard = cards.filter({ hasText: typedSite.origin });
  await expect(typedCard.getByTestId('chip')).toHaveText(['Real: e-mail, phone']);
  await expect(typedCard).toContainText('today');
  await typedCard.getByText('Details').click();
  await expect(typedCard.getByRole('listitem')).toHaveText([
    /^E-mail typed · first .+ · last .+/,
    /^Phone typed · first .+ · last .+/,
  ]);
  const filledCard = cards.filter({ hasText: filledSite.origin });
  await expect(filledCard).toContainText('answer: Generated · filled by extension');
  await expect(filledCard).toContainText('answer: Nothing · not sent');

  await options.getByPlaceholder('Search a site or a field').fill(new URL(filledSite.origin).port);
  await expect(cards).toHaveCount(1);
  await options.getByPlaceholder('Search a site or a field').fill('');
  await options.getByText('Filters and totals').click();
  await options.getByLabel('Kind').selectOption('real');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText(typedSite.origin);
  await options.getByLabel('Kind').selectOption('');

  // D3: by data type.
  await options.getByLabel('By data type').check();
  await options.getByLabel('Data type', { exact: true }).selectOption('phone');
  const groups = options.getByTestId('exposure-type');
  await expect(groups).toHaveCount(1);
  await expect(groups.getByRole('heading')).toHaveText('Phone (2)');
  await expect(groups).toContainText(typedSite.origin);
  await expect(groups).toContainText(filledSite.origin);

  const persisted = JSON.stringify([
    await exposure(),
    await send(setup, 'GET_LOGS'),
    await setup.evaluate(async () => {
      const { storage } = (globalThis as unknown as ChromeApi).chrome;
      return [await storage.local.get(null), await storage.session.get(null)];
    }),
  ]);
  for (const value of [TYPED_EMAIL, TYPED_PHONE, SEARCH, ...generated]) {
    expect(value).not.toBe('');
    expect(persisted).not.toContain(value);
  }
});

test('reloads the ledger after a lock that happened on another tab', async ({
  context,
  extensionId,
}) => {
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extensionId}/popup.html`);
  await setup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await setup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await setup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(setup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(setup, 'SET_APP_SETTINGS', { autoLockSeconds: null, logLevel: 'off' });
  await send(setup, 'FIELDS_SUBMITTED', {
    origin: 'https://ledger.example',
    fields: [{ label: 'Mail', filledByExtension: false, dataType: 'email' }],
  });

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const real = options.getByTestId('count-real');
  const unlock = options.getByRole('button', { name: 'Unlock with Passphrase' });
  const ledgerTab = options.getByRole('button', { name: 'Who knows what' });
  const configurationTab = options.getByRole('button', { name: 'Settings' });
  await expect(real).toHaveText('1');

  // Locked and unlocked again while away: no passphrase is asked for.
  await configurationTab.click();
  await expect(real).toHaveCount(0);
  await send(setup, 'VAULT_LOCK');
  await send(setup, 'VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  await ledgerTab.click();
  await expect(real).toHaveText('1');

  // Still locked on the way back: the notice stays and unlocks from there.
  await configurationTab.click();
  await send(setup, 'VAULT_LOCK');
  await ledgerTab.click();
  await expect(unlock).toBeVisible();
  await expect(real).toHaveCount(0);
  await options.getByPlaceholder('Passphrase', { exact: true }).fill(PASSPHRASE);
  await unlock.click();
  await expect(real).toHaveText('1');
});
