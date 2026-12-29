// The six changes asked after the owner's test in Firefox, against the real build.

import type { BrowserContext, Page } from '@playwright/test';
import {
  type Box,
  buttonBox,
  itemBox,
  menuOrigin,
  noticeBox,
  noticeButtonBox,
} from '../../content/inPageLayout';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
  };
};

const PASSPHRASE = 'correct horse battery staple';
const SETTLE_MS = 700;

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('sign-up.html');
});
test.afterAll(async () => {
  await site.close();
});

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

async function setUpVault(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await popup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null });
  return popup;
}

// What the closed shadow roots render, which only the accessibility tree shows.
async function accessibleNames(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes.map((node) => String(node.name?.value ?? '')).filter(Boolean);
  } finally {
    await cdp.detach();
  }
}

async function openSite(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(site.origin);
  return page;
}

const center = (box: Box): [number, number] => [box.left + box.width / 2, box.top + box.height / 2];

async function choose(page: Page, selector: string, index: number, shot?: string): Promise<void> {
  const { field, width } = await page.locator(selector).evaluate((el) => ({
    field: el.getBoundingClientRect().toJSON() as Box,
    width: document.documentElement.clientWidth,
  }));
  const button = buttonBox(field, width);
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(button));
  await page.waitForTimeout(SETTLE_MS);
  if (shot) await page.screenshot({ path: test.info().outputPath(shot) });
  await page.mouse.click(...center(itemBox(menuOrigin(button, width), index)));
}

async function signUp(page: Page, user: string, password: string): Promise<void> {
  await page.getByLabel('E-mail').fill(user);
  await page.locator('input[name=password]').fill(password);
  await page.evaluate(() => document.querySelector('form')?.requestSubmit());
  await page.waitForURL('**/done');
}

async function answer(page: Page, index: 0 | 1): Promise<void> {
  await expect.poll(() => accessibleNames(page)).toContain('Discard');
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(noticeButtonBox(noticeBox(1280), index)));
}

const saved = (popup: Page) => send(popup, 'GET_CREDENTIAL', { origin: site.origin });
const pending = (popup: Page) => send(popup, 'GET_PENDING_CREDENTIAL', { origin: site.origin });
const history = (popup: Page) => send(popup, 'GET_SUBMISSION_HISTORY', { origin: site.origin });

test('the passphrase is typed twice, scored, and its hint cannot hold it', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const create = popup.getByRole('button', { name: 'Set up with Passphrase' });
  const hint = popup.getByPlaceholder('Hint (optional)');

  await popup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await expect(popup.getByTestId('strength')).toContainText('Strength: Strong');
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse');
  await expect(popup.getByText('The two passphrases are not the same.')).toBeVisible();
  await expect(create).toBeDisabled();
  await popup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await hint.fill(`it is ${PASSPHRASE.toUpperCase()}`);
  await expect(popup.getByText('The hint must not contain the passphrase.')).toBeVisible();
  await expect(create).toBeDisabled();
  await expect(popup.getByText('The hint is not encrypted')).toBeVisible();
  await hint.fill('the comic about horses');
  await popup.screenshot({ path: test.info().outputPath('passphrase.png'), fullPage: true });
  await create.click();

  await popup.getByRole('button', { name: 'Lock vault' }).click();
  await popup.getByRole('button', { name: 'Show hint' }).click();
  await expect(popup.getByText('Hint: the comic about horses')).toBeVisible();
});

test('a password is generated into the password and its visible confirmation', async ({
  context,
  extensionId,
}) => {
  await setUpVault(context, extensionId);
  const page = await openSite(context);
  await expect.poll(() => accessibleNames(page)).toContain('FormMask: choose what to fill');

  await choose(page, 'input[name=password]', 0, 'generate-menu.png');

  const password = page.locator('input[name=password]');
  await expect(password).toHaveValue(/^.{20}$/);
  await expect(page.locator('input[name=confirm]')).toHaveValue(await password.inputValue());
  await expect(page.locator('input[name=trap]')).toHaveValue('');
});

test('nothing is saved on submit; the notice survives the navigation, saves a new login by itself', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'ana@example.com', 'first-password');

  await expect.poll(() => accessibleNames(page)).toContain('Save');
  expect(await saved(popup)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('notice.png') });
  // The page sees an empty element, and neither the password nor the words.
  expect(await page.content()).not.toContain('first-password');
  await page.bringToFront();

  await expect
    .poll(() => saved(popup), { timeout: 20_000 })
    .toEqual([{ kind: 'password', username: 'ana@example.com', password: 'first-password' }]);
  expect(await pending(popup)).toBeNull();

  // The same account with another password is an Update.
  await page.goto(site.origin);
  await signUp(page, 'ana@example.com', 'second-password');
  await expect.poll(() => accessibleNames(page)).toContain('Update');
  // Longer than the countdown: a saved password waits for the press.
  await page.waitForTimeout(10_000);
  expect(await saved(popup)).toMatchObject([{ password: 'first-password' }]);
  await page.screenshot({ path: test.info().outputPath('update.png') });
  await answer(page, 0);
  await expect
    .poll(() => saved(popup))
    .toEqual([{ kind: 'password', username: 'ana@example.com', password: 'second-password' }]);
});

test('Discard saves nothing and takes back the record of the submit', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'bia@example.com', 'refused-password');
  await expect.poll(async () => ((await history(popup)) as unknown[]).length).toBe(1);

  await answer(page, 1);

  await expect.poll(() => pending(popup)).toBeNull();
  await expect.poll(() => history(popup)).toEqual([]);
  expect(await saved(popup)).toEqual([]);
});

test('a click from the page’s own script does not answer the notice', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'caio@example.com', 'some-password');
  await expect.poll(() => accessibleNames(page)).toContain('Discard');
  await page.waitForTimeout(SETTLE_MS);
  await page.evaluate(
    ([x, y]) =>
      document
        .elementFromPoint(x as number, y as number)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    center(noticeButtonBox(noticeBox(1280), 1)),
  );
  expect(await pending(popup)).not.toBeNull();
});

test('the e-mail shows its latest answer only, and the phone warning is a tooltip', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'CREATE_PERSONA', { name: 'Loja', country: 'BR' });
  const page = await openSite(context);
  await expect.poll(() => accessibleNames(page)).toContain('FormMask: choose what to fill');
  const email = page.getByLabel('E-mail');

  await choose(page, 'input[name=email]', 0);
  await expect(email).not.toHaveValue('');
  // ID asks which identity first: the second menu's first row is the one.
  await choose(page, 'input[name=email]', 1);
  await page.waitForTimeout(SETTLE_MS);
  const { field, width } = await email.evaluate((el) => ({
    field: el.getBoundingClientRect().toJSON() as Box,
    width: document.documentElement.clientWidth,
  }));
  await page.mouse.click(...center(itemBox(menuOrigin(buttonBox(field, width), width), 0)));
  await expect
    .poll(async () => {
      const { entries } = (await send(popup, 'GET_ALL_EXPOSURE')) as { entries: unknown[] };
      return entries.length;
    })
    .toBe(2);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.getByRole('button', { name: 'Who knows what' }).click();
  await options.getByText('Details', { exact: true }).click();
  await expect(options.getByText(/answer: ID "Loja" ·/)).toBeVisible();
  await expect(options.getByText(/answer: Generated/)).toHaveCount(0);

  await options.getByRole('button', { name: 'Identities' }).click();
  const about = options.getByRole('button', { name: 'About this phone number' });
  const tooltip = options.getByRole('tooltip').filter({ hasText: 'Not a reserved number' });
  await expect(tooltip).toHaveCSS('opacity', '0');
  await about.focus();
  await expect(tooltip).toHaveCSS('opacity', '1');
  await about.blur();
  await about.hover();
  await expect(tooltip).toHaveCSS('opacity', '1');
  await options.screenshot({ path: test.info().outputPath('tooltip.png') });
});

test('a secret that is not a password gets no generator', async ({ context, extensionId }) => {
  await setUpVault(context, extensionId);
  const checkout = await startFixtureServer('checkout.html');
  try {
    const page = await context.newPage();
    await page.goto(checkout.origin);
    await page.waitForTimeout(SETTLE_MS * 2);
    expect(await accessibleNames(page)).not.toContain('FormMask: choose what to fill');
  } finally {
    await checkout.close();
  }
});

test('the locked notice follows the unlock, and closes once the popup has answered', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await send(popup, 'VAULT_LOCK');
  await signUp(page, 'duda@example.com', 'locked-password');
  await expect.poll(() => accessibleNames(page)).toContain('Login not saved yet');

  await send(popup, 'VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  await page.bringToFront();
  await expect.poll(() => accessibleNames(page)).toContain('Save');

  await send(popup, 'VAULT_LOCK');
  await page.reload();
  await expect.poll(() => accessibleNames(page)).toContain('Login not saved yet');
  await send(popup, 'VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  const { tabId, capturedAt } = (await pending(popup)) as { tabId: number; capturedAt: number };
  // Discard, as Save from a popup opened as a tab may not read the site's tab.
  await send(popup, 'DISCARD_PENDING_CREDENTIAL', { origin: site.origin, tabId, capturedAt });
  await page.bringToFront();
  await expect.poll(() => accessibleNames(page)).not.toContain('Discard');
});

test('a Discard waiting in the popup stops a countdown already running', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'eva@example.com', 'refused-in-popup');
  await expect.poll(() => accessibleNames(page)).toContain('Save');

  const { tabId, capturedAt } = (await pending(popup)) as { tabId: number; capturedAt: number };
  await send(popup, 'VAULT_LOCK');
  await send(popup, 'DISCARD_PENDING_CREDENTIAL', { origin: site.origin, tabId, capturedAt });
  await send(popup, 'VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  await page.bringToFront();
  await page.waitForTimeout(11_000);
  expect(await saved(popup)).toEqual([]);
  expect(await accessibleNames(page)).toContain('Discard');
});

test('the notice follows a resize, still counts and still answers', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'fabi@example.com', 'resized-password');
  await expect.poll(() => accessibleNames(page)).toContain('Save');
  await page.setViewportSize({ width: 900, height: 600 });
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(noticeButtonBox(noticeBox(900), 0)));
  await expect.poll(() => saved(popup), { timeout: 3000 }).toHaveLength(1);
});

test('resize events made by the page do not stop a Discard', async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openSite(context);
  await signUp(page, 'gabi@example.com', 'refused-under-resize');
  await expect.poll(() => accessibleNames(page)).toContain('Discard');
  await page.evaluate(() => {
    setInterval(() => window.dispatchEvent(new Event('resize')), 50);
  });
  await answer(page, 1);

  await expect.poll(() => pending(popup), { timeout: 3000 }).toBeNull();
  expect(await saved(popup)).toEqual([]);
});

test('a field that now asks the current password is not filled', async ({
  context,
  extensionId,
}) => {
  await setUpVault(context, extensionId);
  const page = await openSite(context);
  await expect.poll(() => accessibleNames(page)).toContain('FormMask: choose what to fill');
  const password = page.locator('input[name=password]');
  await password.evaluate((el) => el.setAttribute('autocomplete', 'current-password'));
  await choose(page, 'input[name=password]', 0);
  await page.waitForTimeout(SETTLE_MS);
  await expect(password).toHaveValue('');
});
