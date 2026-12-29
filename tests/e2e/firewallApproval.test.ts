// Phase 3 M6 / Phase 4 M5 / Phase 5 M5 -- the "Pending request", "What
// this site knows about you", and "Saved logins" sections' error paths.
//
// The full detect -> classify -> approve -> autofill loop CANNOT be
// exercised end-to-end here: both stores/firewall.store.ts and
// stores/privacyLedger.store.ts resolve the active tab via
// browser.tabs.query({active:true, currentWindow:true}), and without a
// real user-invoked click on the extension's toolbar icon, Chrome's
// 'activeTab' permission (see wxt.config.ts's own comment on why that
// permission, not the broader 'tabs') never activates -- the returned Tab
// object has `url`/`title` stripped entirely. Playwright has no way to
// simulate that click at all (the same limitation Phase 1's M6 already
// hit for the action icon in general). This is therefore a
// manual-verification requirement (docs/plans/phase-3-identity-firewall.md's
// M6), not something this suite asserts end-to-end.
//
// What CAN be verified here, and is worth a real regression test: that
// this permission gap (stubbed below, since a popup opened as a tab can
// read its own extension URL) fails gracefully in ALL THREE sections -- a clear error
// message, not a crash or a silently blank section.

import { expect, test } from './fixtures/extension';

test('the Pending request, privacy-ledger, and saved-logins sections all show a graceful error when the active tab cannot be resolved', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  // The Tab a real popup gets without 'activeTab': no `url`.
  await popup.addInitScript(() => {
    const { tabs } = (globalThis as unknown as { chrome: { tabs: { query: unknown } } }).chrome;
    tabs.query = async () => [{}];
  });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  // Phase 7 Part A -- these three sections are now gated behind vaultReady
  // (a genuinely minimal "blocked mode" while locked), so the
  // tab-resolution failure this test targets is only reachable once the
  // vault is genuinely unlocked -- unrelated to vault state itself, but
  // still only visible in the DOM once past that gate.
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();

  await expect(
    popup.getByText('Could not load pending request: Could not determine the active tab', {
      exact: true,
    }),
  ).toBeVisible();

  // Both remaining sections show the exact same bare error text -- scoped
  // by their own section heading rather than a global getByText, which
  // would now hit a strict-mode "resolved to N elements" violation with a
  // third section sharing this wording (Phase 5 M5's own addition).
  await expect(
    popup
      .locator('section')
      .filter({ hasText: 'What this site knows about you' })
      .getByText('Could not determine the active tab', { exact: true }),
  ).toBeVisible();
  await expect(
    popup
      .locator('section')
      .filter({ hasText: 'Saved logins' })
      .getByText('Could not determine the active tab', { exact: true }),
  ).toBeVisible();
});

// Phase 7 Part A -- a real regression test for the "blocked mode" itself:
// on a fresh, never-unlocked vault, the popup should show only the header
// and the Vault card, with nothing site-scoped in the DOM at all -- hidden
// inside a closed <details> would still be a leak (not even "Sites detected
// this session," which isn't itself vault-dependent -- a deliberate choice
// confirmed with the user favoring a genuinely minimal locked screen).
test('the popup shows only the header and the Vault card while the vault is locked', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  await expect(popup.getByText('Set up your vault to get started.')).toBeVisible();
  await expect(popup.getByText('Sites detected this session')).toHaveCount(0);
  await expect(popup.getByTestId('more-options')).toHaveCount(0);
  await expect(popup.getByText('Nothing pending for this tab.')).toHaveCount(0);
  await expect(popup.getByText('Saved logins')).toHaveCount(0);
  await expect(popup.getByText('What this site knows about you')).toHaveCount(0);
  await expect(popup.getByText('Forms sent to this site')).toHaveCount(0);

  // The new gear/Options button is present in every vault state, including
  // this one.
  await expect(popup.getByRole('button', { name: 'Open Dashboard' })).toBeVisible();
});
