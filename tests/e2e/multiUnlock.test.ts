// ADR-022: one data key, opened by the passphrase or by a passkey (Windows
// Hello). Chromium's virtual authenticator with PRF stands in for Hello. It
// belongs to one tab, so each test drives popup and dashboard in the same page.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';

declare const chrome: {
  runtime: {
    sendMessage: (m: unknown) => Promise<{ ok: boolean; data?: unknown; error?: string }>;
  };
  storage: {
    local: {
      get: (keys: null) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };
  };
};

const PASSPHRASE = 'correct horse battery staple';
const ORIGIN = 'https://example.com';
const HELLO_UNLOCK = 'Unlock with Windows Hello / passkey';
const HELLO_OFFER = 'Turn on Windows Hello / passkey';

async function openWithAuthenticator(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  });
  return page;
}

const send = (page: Page, message: unknown) =>
  page.evaluate((m) => chrome.runtime.sendMessage(m), message);

const popupUrl = (id: string) => `chrome-extension://${id}/popup.html`;
const optionsUrl = (id: string) => `chrome-extension://${id}/options.html`;
const lockButton = (page: Page) => page.getByRole('button', { name: 'Lock vault' });

async function createVault(page: Page, extensionId: string): Promise<void> {
  await page.goto(popupUrl(extensionId));
  await page.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await page.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(lockButton(page)).toBeVisible();
}

async function lock(page: Page): Promise<void> {
  await lockButton(page).click();
  await expect(page.getByText('Vault is locked.')).toBeVisible();
}

async function unlockWithPassphrase(page: Page): Promise<void> {
  await page.getByPlaceholder('Passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock with Passphrase' }).click();
  await expect(lockButton(page)).toBeVisible();
}

async function unlockWithHello(page: Page): Promise<void> {
  await page.getByRole('button', { name: HELLO_UNLOCK }).click();
  await expect(lockButton(page)).toBeVisible();
}

async function openConfiguration(page: Page, extensionId: string): Promise<void> {
  await page.goto(optionsUrl(extensionId));
  await page.getByRole('button', { name: 'Settings' }).click();
}

test('setup asks for the passphrase, then turns on Hello; both unlock', async ({
  context,
  extensionId,
}) => {
  const page = await openWithAuthenticator(context);
  await page.goto(popupUrl(extensionId));
  await expect(page.getByRole('button', { name: /passkey/i })).toHaveCount(0);
  await createVault(page, extensionId);
  await page.getByRole('button', { name: HELLO_OFFER }).click();
  await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);

  await lock(page);
  // Biometrics first, the passphrase right below it.
  const buttons = page.getByRole('button', { name: /^Unlock with/ });
  await expect(buttons).toHaveText([HELLO_UNLOCK, 'Unlock with Passphrase']);
  await unlockWithHello(page);
  await lock(page);
  await unlockWithPassphrase(page);
});

test('the dashboard removes and adds a passkey, only after the passphrase again', async ({
  context,
  extensionId,
}) => {
  const page = await openWithAuthenticator(context);
  await createVault(page, extensionId);
  await page.getByRole('button', { name: 'Not now' }).click();

  await openConfiguration(page, extensionId);
  const confirm = page.getByPlaceholder('Confirm your passphrase');
  const add = page.getByRole('button', { name: 'Add Windows Hello / passkey' });
  const remove = page.getByRole('button', { name: 'Remove', exact: true });
  await expect(page.getByText('Passphrase (required, cannot be removed)')).toBeVisible();
  await expect(add).toBeDisabled();
  await confirm.fill(PASSPHRASE);
  await add.click();
  await expect(remove).toHaveCount(1);

  await confirm.fill('not the passphrase');
  await remove.click();
  await expect(confirm).toHaveValue('');
  await expect(remove).toHaveCount(1);

  await confirm.fill(PASSPHRASE);
  await remove.click();
  await expect(remove).toHaveCount(0);

  await page.goto(popupUrl(extensionId));
  await lock(page);
  await expect(page.getByRole('button', { name: HELLO_UNLOCK })).toHaveCount(0);
  await unlockWithPassphrase(page);

  await openConfiguration(page, extensionId);
  await confirm.fill(PASSPHRASE);
  await add.click();
  await expect(remove).toHaveCount(1);
  await page.goto(popupUrl(extensionId));
  await lock(page);
  await unlockWithHello(page);

  // Locked, the background refuses whatever the sender claims.
  await lock(page);
  const refused = await send(page, {
    type: 'ADD_PASSKEY',
    payload: { passphrase: PASSPHRASE, credentialId: 'x', prfOutputB64: 'AAAA' },
  });
  expect(refused).toEqual({ ok: false, error: 'VAULT_LOCKED' });
});

test('the log export asks again, by Hello or by passphrase; backup export still works', async ({
  context,
  extensionId,
}) => {
  const page = await openWithAuthenticator(context);
  await createVault(page, extensionId);
  await page.getByRole('button', { name: HELLO_OFFER }).click();
  await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);

  await openConfiguration(page, extensionId);
  await page.getByLabel('Local dev log').selectOption('debug');
  const openConfirm = page.getByRole('button', { name: 'Download logs' });

  await openConfirm.click();
  const [byHello] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Confirm with Windows Hello / passkey' }).click(),
  ]);
  expect(await byHello.path()).toBeTruthy();

  await openConfirm.click();
  await page.getByPlaceholder('Passphrase', { exact: true }).fill(PASSPHRASE);
  const [byPassphrase] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Confirm and download' }).click(),
  ]);
  expect(await byPassphrase.path()).toBeTruthy();

  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  await page.getByPlaceholder('Choose a backup passphrase').fill('another passphrase entirely');
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ]);
  expect(JSON.parse(await readFile((await backup.path()) as string, 'utf-8'))).toMatchObject({
    formatVersion: 2,
  });
});

// backup-sample.json holds test data only.
test('a backup without a keyring restores, then Hello can be turned on', async ({
  context,
  extensionId,
}) => {
  const page = await openWithAuthenticator(context);
  await page.goto(optionsUrl(extensionId));
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  await page
    .locator('input[type=file]')
    .setInputFiles(path.join(import.meta.dirname, 'fixtures/backup-sample.json'));
  await page.getByPlaceholder('Backup passphrase').fill('fixture backup passphrase');
  await page.getByPlaceholder('Choose a new passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Restore + new Passphrase' }).click();
  await page.getByRole('button', { name: HELLO_OFFER }).click();
  await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);

  await page.goto(popupUrl(extensionId));
  await lock(page);
  await unlockWithHello(page);

  expect(await send(page, { type: 'GET_PERSONAL_DATA' })).toMatchObject({
    ok: true,
    data: { email: 'maria@example.com' },
  });
  expect(await send(page, { type: 'GET_CREDENTIAL', payload: { origin: ORIGIN } })).toMatchObject({
    ok: true,
  });
  expect(
    JSON.stringify(await send(page, { type: 'GET_CREDENTIAL', payload: { origin: ORIGIN } })),
  ).toContain('fixture-site-password');
  // Same Service Identity as when it was exported: root secret and salt survived.
  expect(
    await send(page, { type: 'GET_SERVICE_IDENTITY', payload: { origin: ORIGIN } }),
  ).toMatchObject({ data: { identifierB64: '0uYYAAn0skSH/PUe1PP+es0Ne3sZB+ssm51aoJLTDcQ=' } });
});

const INDEX = { ivB64: 'aXY=', ciphertextB64: 'b2xk' };
const OLD_VAULTS = {
  'from before the data key': {
    if_vault_index_v1: INDEX,
    if_vault_unlock_method_v1: 'passkey',
    if_vault_passkey_credential_id_v1: 'b2xk',
  },
  'with the earlier keyring': {
    if_vault_index_v1: INDEX,
    if_vault_keyring_v1: {
      passphrase: { ...INDEX, kdfParams: { t: 2, m: 19456, p: 1 } },
      passkeys: [],
    },
  },
};

for (const [name, oldVault] of Object.entries(OLD_VAULTS)) {
  test(`a vault ${name} shows a clear message and is left untouched`, async ({
    context,
    extensionId,
  }) => {
    await expectOutdated(context, extensionId, oldVault);
  });
}

async function expectOutdated(
  context: BrowserContext,
  extensionId: string,
  oldVault: Record<string, unknown>,
): Promise<void> {
  const page = await context.newPage();
  await page.goto(popupUrl(extensionId));
  await page.evaluate((items) => chrome.storage.local.set(items), oldVault);
  const notice = page.getByText('This vault cannot be opened by this version');

  await page.reload();
  await expect(notice).toBeVisible();
  await expect(page.getByRole('button', { name: /^Unlock/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set up with Passphrase' })).toHaveCount(0);
  expect(
    await send(page, {
      type: 'VAULT_UNLOCK',
      payload: { unlockMethod: 'passphrase', passphrase: PASSPHRASE },
    }),
  ).toEqual({ ok: false, error: 'VAULT_FORMAT_OUTDATED' });

  await page.goto(optionsUrl(extensionId));
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  await expect(notice).toBeVisible();

  const after = await page.evaluate(() => chrome.storage.local.get(null));
  expect(after).toMatchObject(oldVault);
  expect(after).not.toHaveProperty('if_vault_keyring_v2');
}

const WRONG = 'not the passphrase';
const WRONG_MESSAGE = /wrong passphrase/i;
const FIXTURE = path.join(import.meta.dirname, 'fixtures/backup-sample.json');

const vaultStatus = async (page: Page) => (await send(page, { type: 'VAULT_STATUS' })).data;

const lockedWithoutPasskey = { locked: true, passkeyCredentialIds: [] };
const unlockedWithoutPasskey = { locked: false, passkeyCredentialIds: [] };

async function openOtherPopup(context: BrowserContext, extensionId: string): Promise<Page> {
  const other = await context.newPage();
  await other.goto(popupUrl(extensionId));
  return other;
}

async function lockElsewhere(other: Page, page: Page): Promise<void> {
  await send(other, { type: 'VAULT_LOCK' });
  await page.bringToFront();
}

async function unlockElsewhere(other: Page, page: Page): Promise<void> {
  await send(other, {
    type: 'VAULT_UNLOCK',
    payload: { unlockMethod: 'passphrase', passphrase: PASSPHRASE },
  });
  await page.bringToFront();
}

// Counts the registrations started, and holds each one until __release().
async function holdCreate(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __creates: number; __release: () => void };
    w.__creates = 0;
    const create = navigator.credentials.create.bind(navigator.credentials);
    navigator.credentials.create = async (options) => {
      w.__creates++;
      await new Promise<void>((resolve) => {
        w.__release = resolve;
      });
      return create(options);
    };
  });
}

const creates = (page: Page) =>
  page.evaluate(() => (window as unknown as { __creates: number }).__creates);

async function release(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __release: () => void }).__release());
}

async function restoreFixture(
  page: Page,
  extensionId: string,
  backupPassphrase: string,
): Promise<void> {
  await page.goto(optionsUrl(extensionId));
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(FIXTURE);
  await page.getByPlaceholder('Backup passphrase').fill(backupPassphrase);
  await page.getByPlaceholder('Choose a new passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Restore + new Passphrase' }).click();
}

test('a wrong passphrase is never reported as success', async ({ context, extensionId }) => {
  const page = await openWithAuthenticator(context);
  await createVault(page, extensionId);
  await page.getByRole('button', { name: HELLO_OFFER }).click();
  await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);

  await openConfiguration(page, extensionId);
  const confirm = page.getByPlaceholder('Confirm your passphrase');
  const remove = page.getByRole('button', { name: 'Remove', exact: true });
  await confirm.fill(WRONG);
  await remove.click();
  await expect(page.getByText(WRONG_MESSAGE)).toBeVisible();
  await expect(page.getByText('Passkey removed.')).toHaveCount(0);
  await expect(remove).toHaveCount(1);

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await holdCreate(page);
  await confirm.fill(WRONG);
  await page.getByRole('button', { name: 'Add Windows Hello / passkey' }).click();
  await expect(page.getByText(WRONG_MESSAGE)).toBeVisible();
  await expect(page.getByText('Passkey added.')).toHaveCount(0);
  expect(await creates(page)).toBe(0);

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Local dev log').selectOption('debug');
  await page.getByRole('button', { name: 'Download logs' }).click();
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.getByPlaceholder('Passphrase', { exact: true }).fill(WRONG);
  await page.getByRole('button', { name: 'Confirm and download' }).click();
  await expect(page.getByText(WRONG_MESSAGE)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(downloads).toBe(0);

  await page.goto(popupUrl(extensionId));
  await lock(page);
  await page.getByPlaceholder('Passphrase').fill(WRONG);
  await page.getByRole('button', { name: 'Unlock with Passphrase' }).click();
  await expect(page.getByText(WRONG_MESSAGE)).toBeVisible();
  expect(await vaultStatus(page)).toMatchObject({ locked: true });
});

test('a wrong backup passphrase restores nothing and says so', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await restoreFixture(page, extensionId, WRONG);
  await expect(page.getByText(WRONG_MESSAGE)).toBeVisible();
  await expect(page.getByText('Vault restored.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);
  expect(await vaultStatus(page)).toMatchObject({ initialized: false });
});

for (const surface of ['popup', 'dashboard'] as const) {
  const reachOffer = async (page: Page, extensionId: string) => {
    if (surface === 'popup') await createVault(page, extensionId);
    else await restoreFixture(page, extensionId, 'fixture backup passphrase');
    await expect(page.getByRole('button', { name: HELLO_OFFER })).toBeVisible();
  };

  test(`${surface}: a lock from another page withdraws the offer for good`, async ({
    context,
    extensionId,
  }) => {
    const page = await openWithAuthenticator(context);
    await reachOffer(page, extensionId);
    const other = await openOtherPopup(context, extensionId);

    await lockElsewhere(other, page);
    await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);
    expect(await vaultStatus(other)).toMatchObject(lockedWithoutPasskey);

    await unlockElsewhere(other, page);
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);
    expect(await vaultStatus(other)).toMatchObject(unlockedWithoutPasskey);
  });

  test(`${surface}: a cancelled WebAuthn prompt leaves a locked vault locked`, async ({
    context,
    extensionId,
  }) => {
    const page = await openWithAuthenticator(context);
    await reachOffer(page, extensionId);
    const other = await openOtherPopup(context, extensionId);
    await page.bringToFront();
    await page.evaluate(() => {
      navigator.credentials.create = async () => {
        await chrome.runtime.sendMessage({ type: 'VAULT_LOCK' });
        throw new Error('cancelled');
      };
    });

    await page.getByRole('button', { name: HELLO_OFFER }).click();
    await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);
    expect(await vaultStatus(other)).toMatchObject(lockedWithoutPasskey);
  });

  test(`${surface}: lock and unlock during the WebAuthn prompt registers nothing`, async ({
    context,
    extensionId,
  }) => {
    const page = await openWithAuthenticator(context);
    await reachOffer(page, extensionId);
    const other = await openOtherPopup(context, extensionId);
    await page.bringToFront();
    await holdCreate(page);

    await page.getByRole('button', { name: HELLO_OFFER }).click();
    await expect.poll(() => creates(page)).toBe(1);
    await lockElsewhere(other, page);
    await unlockElsewhere(other, page);
    await expect(page.getByRole('button', { name: HELLO_OFFER })).toHaveCount(0);
    await release(page);
    await page.waitForTimeout(1500);

    await expect(page.getByText('Windows Hello / passkey is on.')).toHaveCount(0);
    expect(await vaultStatus(other)).toMatchObject(unlockedWithoutPasskey);
  });
}

test('adding a passkey to a vault locked elsewhere fails and leaves it locked', async ({
  context,
  extensionId,
}) => {
  const page = await openWithAuthenticator(context);
  await createVault(page, extensionId);
  await openConfiguration(page, extensionId);
  await holdCreate(page);
  const other = await openOtherPopup(context, extensionId);
  await lockElsewhere(other, page);

  await page.getByPlaceholder('Confirm your passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Add Windows Hello / passkey' }).click();
  await expect(page.getByText('Unlock the vault to change how it is unlocked.')).toBeVisible();
  expect(await creates(page)).toBe(0);
  expect(await vaultStatus(other)).toMatchObject(lockedWithoutPasskey);
  expect(
    await send(other, { type: 'VERIFY_PASSPHRASE', payload: { passphrase: PASSPHRASE } }),
  ).toEqual({ ok: false, error: 'VAULT_LOCKED' });
});
