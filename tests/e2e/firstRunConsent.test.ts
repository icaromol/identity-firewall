import { expect, test } from './fixtures/extension';

declare const chrome: {
  runtime: { sendMessage: (message: unknown) => Promise<unknown> };
};

test.use({ consentAccepted: false });

test('no vault can be set up before the privacy statement is accepted', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  await expect(popup.getByTestId('first-run-consent')).toContainText('app.addy.io');
  await expect(popup.getByTestId('first-run-consent')).toContainText('stays on this device');
  await expect(popup.getByPlaceholder('Choose a passphrase')).toHaveCount(0);

  const refused = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: 'correct horse battery staple' },
    }),
  );
  expect(refused).toEqual({ ok: false, error: 'CONSENT_REQUIRED' });

  await popup.getByRole('button', { name: 'I understand and accept' }).click();
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
});
