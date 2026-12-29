// Identities tab of the Dashboard (ADR-035): list, create by country, rename, see the
// values, generate again, delete with a confirmation, and the default identity.

import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';

async function openIdentities(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Identities' }).click();
  return options;
}

async function create(options: Page, name: string, country: string): Promise<void> {
  await options.getByLabel('Name', { exact: true }).fill(name);
  await options.getByLabel('Country', { exact: true }).selectOption({ label: country });
  await options.getByRole('button', { name: 'Create identity' }).click();
}

const card = (options: Page, name: string) =>
  options.locator(`[data-testid="identity"][data-name="${name}"]`);

const shown = (identity: ReturnType<typeof card>, label: string) =>
  identity.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');

test('an identity is created for a country and shows every value with its label', async ({
  context,
  extensionId,
}) => {
  const options = await openIdentities(context, extensionId);
  await expect(options.getByText('No identities yet.')).toBeVisible();

  await create(options, 'Shopping', 'Germany');
  const identity = card(options, 'Shopping');
  await expect(identity).toBeVisible();

  for (const label of [
    'First name',
    'Last name',
    'Birth date',
    'E-mail',
    'Phone',
    'Street',
    'Number',
    'City',
    'State',
    'Postal code',
    'Country',
    'Company',
  ]) {
    await expect(shown(identity, label)).not.toBeEmpty();
  }
  await expect(shown(identity, 'E-mail')).toContainText('@example.com');
  await expect(identity.getByText('Not a reserved number')).toHaveCount(0);

  await options.reload();
  await options.getByRole('button', { name: 'Identities' }).click();
  await expect(card(options, 'Shopping')).toBeVisible();
});

test('a Brazilian identity says its phone number is not reserved', async ({
  context,
  extensionId,
}) => {
  const options = await openIdentities(context, extensionId);
  await create(options, 'Compras', 'Brazil');

  const identity = card(options, 'Compras');
  await expect(identity.getByText('Not a reserved number')).toBeVisible();
  await expect(shown(identity, 'National ID')).not.toBeEmpty();
  await expect(shown(identity, 'Neighbourhood')).not.toBeEmpty();
});

test('an identity can be renamed and its values generated again', async ({
  context,
  extensionId,
}) => {
  const options = await openIdentities(context, extensionId);
  await create(options, 'Shopping', 'France');

  const identity = card(options, 'Shopping');
  const before = await shown(identity, 'E-mail').innerText();

  await identity.getByRole('button', { name: 'Generate again' }).click();
  await expect(shown(card(options, 'Shopping'), 'E-mail')).not.toHaveText(before);

  await identity.getByLabel('Identity name', { exact: false }).fill('Travel');
  await identity.getByRole('button', { name: 'Rename' }).click();
  await expect(card(options, 'Travel')).toBeVisible();
  await expect(card(options, 'Shopping')).toHaveCount(0);

  await options.reload();
  await options.getByRole('button', { name: 'Identities' }).click();
  await expect(card(options, 'Travel')).toBeVisible();
});

test('the default identity is chosen from the list or set to always ask', async ({
  context,
  extensionId,
}) => {
  const options = await openIdentities(context, extensionId);
  await create(options, 'Shopping', 'Germany');
  await expect(card(options, 'Shopping')).toBeVisible();
  await create(options, 'Travel', 'United States');
  await expect(card(options, 'Travel')).toBeVisible();

  const select = options.getByLabel('Default identity');
  await expect(select).toHaveValue('');
  await expect(select.locator('option:checked')).toHaveText('Always ask');

  await select.selectOption({ label: 'Travel' });
  await expect(select.locator('option:checked')).toHaveText('Travel');
  await expect(options.getByText('Default identity updated.')).toBeVisible();

  await options.reload();
  await options.getByRole('button', { name: 'Identities' }).click();
  await expect(options.getByLabel('Default identity').locator('option:checked')).toHaveText(
    'Travel',
  );

  await options.getByLabel('Default identity').selectOption({ label: 'Always ask' });
  await expect(options.getByText('Default identity updated.')).toBeVisible();
  await options.reload();
  await options.getByRole('button', { name: 'Identities' }).click();
  await expect(options.getByLabel('Default identity').locator('option:checked')).toHaveText(
    'Always ask',
  );
});

test('deleting an identity asks first, and a deleted default goes back to always ask', async ({
  context,
  extensionId,
}) => {
  const options = await openIdentities(context, extensionId);
  await create(options, 'Shopping', 'United Kingdom');
  await expect(card(options, 'Shopping')).toBeVisible();
  await options.getByLabel('Default identity').selectOption({ label: 'Shopping' });
  await expect(options.getByLabel('Default identity').locator('option:checked')).toHaveText(
    'Shopping',
  );

  const questions: string[] = [];
  let accept = false;
  options.on('dialog', (dialog) => {
    questions.push(dialog.message());
    return accept ? dialog.accept() : dialog.dismiss();
  });

  await card(options, 'Shopping').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => questions.length).toBe(1);
  expect(questions[0]).toContain('Shopping');
  await expect(card(options, 'Shopping')).toBeVisible();

  accept = true;
  await card(options, 'Shopping').getByRole('button', { name: 'Delete' }).click();
  await expect(options.getByText('No identities yet.')).toBeVisible();
  await expect(options.getByLabel('Default identity').locator('option:checked')).toHaveText(
    'Always ask',
  );
});
