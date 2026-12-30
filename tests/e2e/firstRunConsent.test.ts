import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';
import { startFixtureServer } from './fixtures/server';

declare const chrome: {
  runtime: { sendMessage: (message: unknown) => Promise<unknown> };
  storage: { session: { get: (keys: null) => Promise<object> } };
};

test.use({ consentAccepted: false });

async function acceptStatement(popup: Page): Promise<void> {
  const dashboard = await popup.context().newPage();
  await dashboard.goto(popup.url().replace('popup.html', 'options.html'));
  await dashboard.getByRole('button', { name: 'I have read and accept' }).click();
  // The statement leaves once the answer is stored.
  await expect(dashboard.getByTestId('first-run-consent')).toHaveCount(0);
  await dashboard.close();
  await popup.reload();
}

test('no vault can be set up before the privacy statement is accepted', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  await expect(popup.getByTestId('first-run-consent')).toContainText('stays in this browser');
  await expect(popup.getByPlaceholder('Choose a passphrase')).toHaveCount(0);

  const refused = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: 'correct horse battery staple' },
    }),
  );
  expect(refused).toEqual({ ok: false, error: 'CONSENT_REQUIRED' });

  const [statement] = await Promise.all([
    context.waitForEvent('page'),
    popup.getByRole('button', { name: 'Read and accept' }).click(),
  ]);
  await expect(statement.getByTestId('first-run-consent')).toContainText('app.addy.io');
  await expect(statement.getByTestId('first-run-consent')).toContainText('stays on this device');
  await statement.getByRole('button', { name: 'I have read and accept' }).click();
  await expect(statement.getByTestId('first-run-consent')).toHaveCount(0);
  await popup.reload();
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
});

test('a form sent before the statement is accepted leaves nothing behind', async ({
  context,
  extensionId,
}) => {
  const passphrase = 'correct horse battery staple';
  const email = 'before@consent.example';
  const password = 'typed-password-asdfgh';
  const site = await startFixtureServer('submission.html');
  try {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const send = (type: string, payload: object = {}) =>
      popup.evaluate((message) => chrome.runtime.sendMessage(message), { type, payload });
    const session = async () =>
      JSON.stringify(await popup.evaluate(() => chrome.storage.session.get(null)));

    const page = await context.newPage();
    await page.goto(site.origin);
    // The content script is running once the form is known to the background.
    await expect.poll(session).toContain(site.origin);
    await page.locator('[name=email]').fill(email);
    await page.locator('[name=pass]').fill(password);
    await page.getByRole('button', { name: 'Send' }).click();
    // Nothing should happen, so there is nothing to poll for.
    await page.waitForTimeout(1000);

    const held = await session();
    expect.soft(held).not.toContain(email);
    expect.soft(held).not.toContain(password);
    expect.soft(held).not.toContain('if_pending_');

    await popup.bringToFront();
    await acceptStatement(popup);
    await popup.getByPlaceholder('Choose a passphrase').fill(passphrase);
    await popup.getByPlaceholder('Repeat the passphrase').fill(passphrase);
    await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
    await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
    await send('VAULT_LOCK');
    await send('VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase });
    // The held records are written after the unlock answers.
    await popup.waitForTimeout(1000);

    expect(await send('GET_SUBMISSION_HISTORY', { origin: site.origin })).toEqual({
      ok: true,
      data: [],
    });
  } finally {
    await site.close();
  }
});

test('no button is drawn on a page before the statement is accepted', async ({
  context,
  extensionId,
}) => {
  const site = await startFixtureServer('submission.html');
  try {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const page = await context.newPage();
    await page.goto(site.origin);
    await expect
      .poll(async () =>
        JSON.stringify(await popup.evaluate(() => chrome.storage.session.get(null))),
      )
      .toContain(site.origin);
    // Nothing should be drawn, so there is nothing to poll for.
    await page.waitForTimeout(1000);
    // The buttons live in a <div> that is a child of <html>.
    const host = page.locator(':root > div');
    await expect(host).toHaveCount(0);

    await popup.bringToFront();
    await acceptStatement(popup);
    await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
    await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
    await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
    await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

    await page.bringToFront();
    await page.reload();
    await expect(host).toHaveCount(1);
  } finally {
    await site.close();
  }
});

for (const tab of ['Who knows what', 'Backup']) {
  test(`the Dashboard left open shows the vault created in the popup: ${tab}`, async ({
    context,
    extensionId,
  }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const [dashboard] = await Promise.all([
      context.waitForEvent('page'),
      popup.getByRole('button', { name: 'Read and accept' }).click(),
    ]);
    await dashboard.getByRole('button', { name: 'I have read and accept' }).click();
    await expect(dashboard.getByRole('heading', { name: 'Vault not set up' })).toBeVisible();

    await popup.reload();
    await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
    await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
    await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
    await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
    await popup.getByRole('button', { name: 'Open Dashboard' }).click();

    await dashboard.bringToFront();
    await dashboard.getByRole('button', { name: tab, exact: true }).click();
    await expect(dashboard.getByRole('button', { name: 'Lock', exact: true })).toBeVisible();
    await expect(dashboard.getByRole('heading', { name: 'Vault not set up' })).toHaveCount(0);
    await expect(dashboard.getByText('No vault yet')).toHaveCount(0);
    if (tab === 'Backup') await expect(dashboard.getByText('Export backup')).toBeVisible();
  });
}
