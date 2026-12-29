// The UI half of the passphrase minimum: every form that CHOOSES a
// passphrase keeps its submit button disabled below 12 characters. The
// background half is covered by tests/unit/shared/messages.test.ts.

import { expect, test } from './fixtures/extension';

const SHORT = 'a'.repeat(11);
const ENOUGH = 'a'.repeat(12);
const HINT = 'At least 12 characters.';

test('vault setup rejects a short passphrase in the popup and the dashboard', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  for (const page of [popup, options]) {
    await page.bringToFront();
    const input = page.getByPlaceholder('Choose a passphrase');
    const button = page.getByRole('button', { name: 'Set up with Passphrase' });
    const again = page.getByPlaceholder('Repeat the passphrase');
    await expect(page.getByText(HINT)).toBeVisible();
    await input.fill(SHORT);
    await again.fill(SHORT);
    await expect(button).toBeDisabled();
    await input.press('Enter');
    await expect(input).toHaveValue(SHORT);
    await input.fill(ENOUGH);
    await again.fill(ENOUGH);
    await expect(button).toBeEnabled();
  }
});

test('restore and export reject a short new passphrase', async ({ context, extensionId }) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Backup', exact: true }).click();

  await options.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await options.getByPlaceholder('Backup passphrase').fill('old');
  const newPassphrase = options.getByPlaceholder('Choose a new passphrase');
  const restore = options.getByRole('button', { name: 'Restore + new Passphrase' });
  await newPassphrase.fill(SHORT);
  await expect(restore).toBeDisabled();
  await newPassphrase.fill(ENOUGH);
  await expect(restore).toBeEnabled();

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill(ENOUGH);
  await popup.getByPlaceholder('Repeat the passphrase').fill(ENOUGH);
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  await options.reload();
  await options.getByRole('button', { name: 'Backup', exact: true }).click();
  const backupPassphrase = options.getByPlaceholder('Choose a backup passphrase');
  const download = options.getByRole('button', { name: 'Download backup' });
  await expect(options.getByText(HINT)).toBeVisible();
  await backupPassphrase.fill(SHORT);
  await expect(download).toBeDisabled();
  await backupPassphrase.fill(ENOUGH);
  await expect(download).toBeEnabled();
});
