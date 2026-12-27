// The buttons beside each field, against the real build and a hostile page:
// only a real click on the button and then on a choice writes a value, and
// the page's own scripts, styles and moves get nothing (ADR-029).

import type { BrowserContext, Page } from '@playwright/test';
import {
  type Box,
  buttonBox,
  formButtonBox,
  itemBox,
  menuOrigin,
} from '../../content/inPageLayout';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
  };
};
type Hostile = { hostile: { found: string[]; clicks: number } };

interface LedgerEntry {
  disclosedFields: Record<string, string>;
}

const REAL_EMAIL = 'fulana@example.com';
const REAL_NAME = 'Fulana Real';
const BUTTON_NAME = 'Identity Firewall: choose what to fill';
// Longer than the 500 ms a button or menu must stay still before a click counts.
const SETTLE_MS = 700;

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

async function extensionPage(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  return popup;
}

async function setUpVault(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await extensionPage(context, extensionId);
  await popup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await popup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(popup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(popup, 'SET_APP_SETTINGS', { autoLockSeconds: null });
  await send(popup, 'SET_PERSONAL_DATA', { email: REAL_EMAIL, firstName: REAL_NAME });
  return popup;
}

// The closed shadow root is out of the page's reach, and of Playwright's
// selectors; the accessibility tree still shows what it renders.
async function accessibleNames(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    return nodes.map((node) => String(node.name?.value ?? '')).filter(Boolean);
  } finally {
    await cdp.detach();
  }
}

async function buttonCount(page: Page): Promise<number> {
  return (await accessibleNames(page)).filter((name) => name === BUTTON_NAME).length;
}

async function openFixture(context: BrowserContext, origin: string): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin);
  return page;
}

const center = (box: Box): [number, number] => [box.left + box.width / 2, box.top + box.height / 2];

async function layout(page: Page, selector: string) {
  const { field, width } = await page.locator(selector).evaluate((el) => ({
    field: el.getBoundingClientRect().toJSON() as Box,
    width: document.documentElement.clientWidth,
  }));
  const button = buttonBox(field, width);
  const menu = menuOrigin(button, width);
  return { button, item: (index: number) => itemBox(menu, index) };
}

async function choose(page: Page, selector: string, index: number): Promise<void> {
  const { button, item } = await layout(page, selector);
  await page.mouse.click(...center(button));
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(item(index)));
}

async function disclosed(popup: Page): Promise<Record<string, string>[]> {
  const { entries } = (await send(popup, 'GET_ALL_EXPOSURE')) as { entries: LedgerEntry[] };
  return entries.map((entry) => entry.disclosedFields).filter((d) => Object.keys(d).length > 0);
}

async function expectNothingLeaked(page: Page): Promise<void> {
  const { found, clicks } = await page.evaluate(() => (globalThis as unknown as Hostile).hostile);
  expect(found).toEqual([]);
  expect(clicks).toBeGreaterThan(0);
}

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('in-page-hostile.html');
});
test.afterAll(async () => {
  await site.close();
});

test('nothing is drawn while no vault exists', async ({ context, extensionId }) => {
  const popup = await extensionPage(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => send(popup, 'GET_ORIGIN_STATE', { origin: site.origin })).not.toBeNull();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => document.querySelector('identity-firewall'))).toBeNull();
});

test('a real click on the button and on Real fills that field only, and is recorded', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  // E-mail and the first name of the form added later; not the colour.
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  const { button } = await layout(page, 'input[name=email]');
  await page.mouse.click(...center(button));
  await expect.poll(() => accessibleNames(page)).toEqual(expect.arrayContaining(['Real', 'Fake']));
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center((await layout(page, 'input[name=email]')).item(0)));

  await expect(page.locator('input[name=email]')).toHaveValue(REAL_EMAIL);
  await expect(page.locator('input[name=first-name]')).toHaveValue('');
  await expect(page.locator('input[name=colour]')).toHaveValue('');
  await expect.poll(() => disclosed(popup)).toEqual([{ email: 'real' }]);
  await expectNothingLeaked(page);
});

test('a form added after load gets a button, and Fake fills a fake value', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await choose(page, 'input[name=first-name]', 1);

  const name = page.locator('input[name=first-name]');
  await expect(name).not.toHaveValue('');
  expect(await name.inputValue()).not.toBe(REAL_NAME);
  await expect.poll(() => disclosed(popup)).toEqual([{ firstName: 'synthetic' }]);
});

async function formButton(page: Page, formIndex: number): Promise<Box> {
  const { rect, width } = await page
    .locator('form')
    .nth(formIndex)
    .evaluate((el) => ({
      rect: el.getBoundingClientRect().toJSON() as Box,
      width: document.documentElement.clientWidth,
    }));
  return formButtonBox(rect, width);
}

test('the button at the top of a form fills what the popup would preselect and says what is left', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'real' });
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await page.mouse.click(...center(await formButton(page, 0)));

  await expect(page.locator('input[name=email]')).toHaveValue(REAL_EMAIL);
  await expect(page.locator('input[name=colour]')).toHaveValue('');
  await expect.poll(() => accessibleNames(page)).toContain('Filled: E-mail.');
  expect(await accessibleNames(page)).toContain('Required, fill by hand: Favourite colour.');
  await expect.poll(() => disclosed(popup)).toEqual([{ email: 'real' }]);
  await expectNothingLeaked(page);
});

test('a click on the form button right after the form moved is ignored', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'real' });
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  const before = await formButton(page, 0);
  await page
    .locator('form')
    .first()
    .evaluate((el) => {
      el.style.marginLeft = '30px';
    });
  await page.mouse.click(...center(before));
  await page.mouse.click(...center(await formButton(page, 0)));
  await expect(page.locator('input[name=email]')).toHaveValue('');
  expect(await disclosed(popup)).toEqual([]);
});

test("the page's own clicks, styles and reads get nothing", async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(2000);

  for (const name of ['email', 'first-name', 'colour']) {
    await expect(page.locator(`input[name=${name}]`)).toHaveValue('');
  }
  expect(await disclosed(popup)).toEqual([]);
  await expectNothingLeaked(page);
});

test('a click right after the field moved is ignored', async ({ context, extensionId }) => {
  await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  const email = page.locator('input[name=email]');
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  // The menu is open; the page then slides the field, and the menu with it.
  const before = await layout(page, 'input[name=email]');
  await page.mouse.click(...center(before.button));
  await page.waitForTimeout(SETTLE_MS);
  await email.evaluate((el) => {
    el.style.marginLeft = '30px';
  });
  await page.mouse.click(...center(before.item(0)));
  // A button that has just moved does not open.
  const after = await layout(page, 'input[name=email]');
  await page.mouse.click(...center(after.button));
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(after.item(0)));
  await expect(email).toHaveValue('');

  await choose(page, 'input[name=email]', 0);
  await expect(email).toHaveValue(REAL_EMAIL);
});

test('a button the page shifted does nothing', async ({ context, extensionId }) => {
  await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await page.evaluate(() =>
    document
      .querySelector('identity-firewall')
      ?.setAttribute('style', 'position: fixed; top: 0; left: 30px; z-index: 2147483647'),
  );
  const { button, item } = await layout(page, 'input[name=email]');
  const shifted = (box: Box): Box => ({ ...box, left: box.left + 30 });
  await page.mouse.click(...center(shifted(button)));
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(shifted(item(0))));
  await expect(page.locator('input[name=email]')).toHaveValue('');
});

test('a field hidden while the menu is open is not filled', async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  const email = page.locator('input[name=email]');
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  const { button, item } = await layout(page, 'input[name=email]');
  await page.mouse.click(...center(button));
  await page.waitForTimeout(SETTLE_MS);
  await email.evaluate((el) => {
    el.style.opacity = '0.05';
  });
  await page.mouse.click(...center(item(0)));

  await expect
    .poll(() => accessibleNames(page))
    .toContain('Nothing was filled: the field is hidden or covered, or the page changed.');
  await expect(email).toHaveValue('');
  expect(await disclosed(popup)).toEqual([]);
});

test('while the vault is locked the menu asks to unlock and fills nothing', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'VAULT_LOCK');
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await choose(page, 'input[name=email]', 0);

  const names = await accessibleNames(page);
  expect(names).toContain(
    'Identity Firewall is locked. Unlock it from the toolbar button, then click here again.',
  );
  expect(names).not.toContain('Real');
  await expect(page.locator('input[name=email]')).toHaveValue('');
});
