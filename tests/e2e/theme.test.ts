import { expect, test } from './fixtures/extension';

const PASSPHRASE = 'correct horse battery staple';

test('the theme follows the system until the visitor picks one, in both pages', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const theme = () => popup.locator('html').getAttribute('data-theme');
  const background = () => popup.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const shot = (name: string) => popup.screenshot({ path: test.info().outputPath(name) });

  expect(await theme()).toBe('dark');
  expect(await background()).toBe('rgb(13, 17, 32)');
  await shot('popup-setup-dark.png');
  await popup.emulateMedia({ colorScheme: 'light' });
  await expect.poll(theme).toBe('light');
  await shot('popup-setup-light.png');

  await popup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await popup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await shot('popup-light.png');

  const options = await context.newPage();
  await options.emulateMedia({ colorScheme: 'light' });
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  await popup.getByRole('button', { name: 'Theme: automatic' }).click();
  await popup.getByRole('button', { name: 'Theme: light' }).click();
  expect(await theme()).toBe('dark');
  await expect(options.locator('html')).toHaveAttribute('data-theme', 'dark');
  await shot('popup-dark.png');
  await popup.reload();
  expect(await theme()).toBe('dark');

  await options.bringToFront();
  for (const [tab, name] of [
    ['Who knows what', 'ledger'],
    ['Personal data', 'data'],
    ['Settings', 'settings'],
    ['Backup', 'backup'],
  ]) {
    await options
      .getByRole('button', { name: tab as string })
      .first()
      .click();
    await options.screenshot({ path: test.info().outputPath(`dash-${name}-dark.png`) });
  }

  await options.getByRole('button', { name: 'Lock' }).first().click();
  await options.getByRole('button', { name: 'Who knows what' }).click();
  await expect(options.getByRole('heading', { name: 'Vault is locked' })).toBeVisible();
  await options.screenshot({ path: test.info().outputPath('dash-locked-dark.png') });
});
