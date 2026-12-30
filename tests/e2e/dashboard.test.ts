// Phase 6 -- the Options page (entrypoints/options/), this project's first
// UI surface that isn't the popup. Unlike the popup's firewall/single-
// origin-ledger sections (firewallApproval.test.ts's own documented
// limitation), none of this page's three tabs depend on
// browser.tabs.query -- so unlike those, this page needs no graceful-
// degradation-only treatment; the tab strip and every tab's content can be
// exercised directly.
//
// GET_ALL_EXPOSURE reads the same encrypted vault index
// GET_PERSONAL_DATA does, so on a fresh, uninitialized vault (no setup has
// happened in this context) the ledger tab correctly shows the same
// VaultLockedNotice component Personal Data shows (its "Vault not set up"
// branch specifically, since this context's vault was never initialized
// at all -- see components/ui/VaultLockedNotice.vue), not the "no sites
// yet" empty-list message -- that message only appears once the vault is
// unlocked and genuinely has no recorded disclosures.

import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures/extension';

test('the Options page opens with the tab strip and defaults to "Who knows what about me"', async ({
  context,
  extensionId,
}) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  await expect(options.getByRole('heading', { name: 'FormMask' })).toBeVisible();
  await expect(options.getByRole('heading', { name: 'Vault not set up' })).toBeVisible();
});

test('switching tabs shows the content for each panel', async ({ context, extensionId }) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  // No vault yet in this fresh context -- the Backup & Recovery tab's
  // uninitialized-state messaging is exactly what should show.
  await options.getByRole('button', { name: 'Backup', exact: true }).click();
  await expect(
    options.getByText(
      'No vault yet. Open the extension icon to set one up, or restore one from a backup below.',
    ),
  ).toBeVisible();

  await options.getByRole('button', { name: 'Personal data' }).click();
  await expect(options.getByRole('heading', { name: 'Vault not set up' })).toBeVisible();

  await options.getByRole('button', { name: 'Who knows what' }).click();
  await expect(options.getByRole('heading', { name: 'Vault not set up' })).toBeVisible();
});

test('an unlocked vault with no recorded disclosures shows the ledger tab’s empty state', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(
    options.getByText('No sites have any recorded disclosures or denials yet.'),
  ).toBeVisible();
});

test('the Backup & Recovery tab exports a real backup file once unlocked', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Backup', exact: true }).click();

  await options.getByPlaceholder('Choose a backup passphrase').fill('another passphrase entirely');
  const [download] = await Promise.all([
    options.waitForEvent('download'),
    options.getByRole('button', { name: 'Download backup' }).click(),
  ]);

  // Proves the moved UI actually drives vault.store.ts's real
  // exportBackup() -> a genuine EXPORT_VAULT_BACKUP round trip and file
  // download, not just that the button renders. The crypto/schema
  // correctness of the bundle itself is already covered by Phase 2 M7's
  // own unit/e2e tests, unchanged by this move -- this test's job is only
  // to confirm the relocated form still works end to end from its new home.
  const path = await download.path();
  expect(path).toBeTruthy();
  const content = await readFile(path as string, 'utf-8');
  const bundle = JSON.parse(content);
  expect(bundle).toMatchObject({ formatVersion: 2, kdf: 'argon2id' });
  expect(bundle.ciphertextB64).toBeTruthy();

  // Before the UI-quality pass, a successful export gave literally no
  // on-screen confirmation beyond the file landing in the Downloads
  // folder -- components/ui/UiToastHost.vue's toast is the first feedback
  // this action has ever had.
  await expect(options.getByRole('status').filter({ hasText: 'Backup downloaded.' })).toBeVisible();
});

// Phase 7 Part A M3 -- unlike every other tab, Configuration doesn't
// depend on the vault being unlocked at all (background/settings/ is
// plain browser.storage.local, by design -- see
// docs/plans/autolock-and-configuration.md's module-boundary decision),
// so this is fully e2e-testable on a completely fresh context.
test('the Configuration tab shows and persists app-settings changes', async ({
  context,
  extensionId,
}) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Settings' }).click();

  const autoLockSelect = options.getByLabel('Auto-lock after');
  await expect(autoLockSelect).toHaveValue('30');

  await expect(options.getByText('Manual (click Fill)')).toBeVisible();
  await expect(options.getByRole('radio', { name: 'Auto-fill' })).toBeDisabled();

  // Applies immediately, no separate Save button -- matches the popup's
  // own Safe Mode toggle convention for a preference switch.
  //
  // A forced click, not .check() -- UiToggle's real <input type=checkbox>
  // is visually hidden (Tailwind's sr-only) underneath the visible track
  // span that carries the actual styling, so Playwright's default
  // actionability check can never find a clickable point on the input
  // itself. The underlying interaction genuinely works for a real mouse
  // user (the surrounding <label> forwards the click to the control) --
  // this is a known, already-accepted testing limitation of this exact
  // custom-toggle pattern, not a real bug in the component.
  await autoLockSelect.selectOption('never');

  // autoLockSelectValue reads straight from
  // the store's own `data`, which only updates once SET_APP_SETTINGS's
  // response actually resolves -- waiting for it here (rather than
  // reloading immediately) confirms the round trip settled before
  // asserting persistence, instead of racing it (/code-review, angle B).
  await expect(autoLockSelect).toHaveValue('never');

  await options.reload();
  await options.getByRole('button', { name: 'Settings' }).click();
  await expect(options.getByLabel('Auto-lock after')).toHaveValue('never');
});

test('the header locks the vault, and there is no differences tab while nothing differs', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Personal data' }).click();
  await options.getByLabel('First name', { exact: true }).fill('Fulana');
  await expect(options.getByRole('button', { name: 'Resolve differences' })).toHaveCount(0);

  await options.getByRole('button', { name: 'Lock', exact: true }).click();
  await expect(options.getByRole('heading', { name: 'Vault is locked' })).toBeVisible();
  await expect(options.getByLabel('First name', { exact: true })).toHaveCount(0);
  await expect(options.getByRole('button', { name: 'Lock', exact: true })).toHaveCount(0);
});

test('a wrong passphrase on the locked Backup tab shows one error, then the right one unlocks', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Lock', exact: true }).click();
  await options.getByRole('button', { name: 'Backup', exact: true }).click();

  await options.getByPlaceholder('Passphrase', { exact: true }).fill('not the passphrase');
  await options.getByRole('button', { name: 'Unlock with Passphrase' }).click();
  await expect(options.getByText('Could not decrypt')).toHaveCount(1);

  await options
    .getByPlaceholder('Passphrase', { exact: true })
    .fill('correct horse battery staple');
  await options.getByRole('button', { name: 'Unlock with Passphrase' }).click();
  await expect(options.getByRole('button', { name: 'Download backup' })).toBeVisible();
});

test('the Backup tab shows a failed restore with no vault and a failed export when unlocked', async ({
  context,
  extensionId,
}) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Backup', exact: true }).click();

  await options.locator('input[type="file"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from('not json'),
  });
  await options.getByPlaceholder('Backup passphrase').fill('another passphrase entirely');
  await options.getByPlaceholder('Choose a new passphrase').fill('correct horse battery staple');
  await options.getByRole('button', { name: 'Restore + new Passphrase' }).click();
  await expect(options.getByText('That file is not valid JSON')).toHaveCount(1);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  await options.reload();
  await options.getByRole('button', { name: 'Backup', exact: true }).click();
  // The export has no failure a user can provoke on demand, so the reply is faked.
  await options.evaluate(() => {
    const { runtime } = (
      globalThis as unknown as {
        chrome: { runtime: { sendMessage: (message: unknown) => Promise<unknown> } };
      }
    ).chrome;
    runtime.sendMessage = async () => ({ ok: false, error: 'Export failed on purpose' });
  });
  await options.getByPlaceholder('Choose a backup passphrase').fill('another passphrase entirely');
  await options.getByRole('button', { name: 'Download backup' }).click();
  await expect(options.getByText('Export failed on purpose')).toHaveCount(1);
});
