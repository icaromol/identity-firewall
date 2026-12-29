import { expect, test } from './fixtures/extension';

const PASSPHRASE = 'correct horse battery staple';

test('custom field drafts survive saving, and the default choice survives an unlock', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await popup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Personal data' }).click();
  const section = options.getByTestId('custom-fields');
  const rows = section.getByTestId('custom-field');
  const newLabel = section.getByLabel('New label');
  const newValue = section.locator('form').getByLabel('Value');
  for (const [label, value] of [
    ['Plan', '1'],
    ['Club', '2'],
  ] as const) {
    await newLabel.fill(label);
    await newValue.fill(value);
    await section.getByRole('button', { name: 'Add' }).click();
    await expect(newLabel).toHaveValue('');
  }

  // Saving one row leaves the draft of the other alone.
  await rows.nth(0).getByLabel('Value').fill('10');
  await rows.nth(1).getByLabel('Value').fill('draft');
  await rows.nth(0).getByRole('button', { name: 'Save' }).click();
  await expect(rows.nth(0).getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(rows.nth(1).getByLabel('Value')).toHaveValue('draft');

  // Typed after the click and before the answer: it stays.
  await newLabel.fill('Gym');
  await newValue.fill('3');
  await section.locator('form').evaluate((form) => {
    (form as HTMLFormElement).requestSubmit();
    const value = form.querySelectorAll('input')[1] as HTMLInputElement;
    value.value = 'next';
    value.dispatchEvent(new Event('input'));
  });
  await expect(rows).toHaveCount(3);
  await expect(newLabel).toHaveValue('');
  await expect(newValue).toHaveValue('next');

  // The stored default shows even when another tab did the unlocking.
  await options.getByRole('button', { name: 'Personal data' }).click();
  const select = options.locator('#default-behaviour-select');
  await select.selectOption('ask');
  await expect(options.getByText('Default behaviour updated.')).toBeVisible();

  await popup.getByRole('button', { name: 'Lock vault' }).click();
  await options.reload();
  await options.getByPlaceholder('Passphrase').fill(PASSPHRASE);
  await options.getByRole('button', { name: 'Unlock with Passphrase' }).click();
  await options.getByRole('button', { name: 'Personal data' }).click();
  await expect(select).toHaveValue('ask');
});
