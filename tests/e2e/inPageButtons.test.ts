// The buttons beside each field, against the real build and a hostile page:
// only a real click on the button and then on a choice writes a value, never a
// real one, and the page's own scripts, styles and moves get nothing (ADR-029).

import { createServer } from 'node:http';
import type { BrowserContext, Page } from '@playwright/test';
import {
  type Box,
  buttonBox,
  formButtonBox,
  HEADING_HEIGHT,
  ITEM_HEIGHT,
  itemBox,
  MENU_PADDING,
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
  await popup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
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
  expect(await page.evaluate(() => document.querySelector(':root > div'))).toBeNull();
});

test('a real click on the button and on Generated fills that field only, and is recorded', async ({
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
  await expect.poll(() => accessibleNames(page)).toContain('Generated');
  expect(await accessibleNames(page)).not.toContain('Real');
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center((await layout(page, 'input[name=email]')).item(0)));

  const email = page.locator('input[name=email]');
  await expect(email).not.toHaveValue('');
  expect(await email.inputValue()).not.toBe(REAL_EMAIL);
  await expect(page.locator('input[name=first-name]')).toHaveValue('');
  await expect(page.locator('input[name=colour]')).toHaveValue('');
  await expect.poll(() => disclosed(popup)).toEqual([{ email: 'synthetic' }]);
  await expectNothingLeaked(page);
});

test('a form added after load gets a button, and Generated fills a fake value', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await choose(page, 'input[name=first-name]', 0);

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

test('the form button writes no real data and sends the user to the toolbar button', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'real' });
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await page.mouse.click(...center(await formButton(page, 0)));

  await expect
    .poll(() => accessibleNames(page))
    .toEqual(
      expect.arrayContaining([
        'Nothing was filled.',
        'Left empty, real data: E-mail. Use the Identity Firewall toolbar button.',
        'Required, fill by hand: Favourite colour.',
      ]),
    );
  await expect(page.locator('input[name=email]')).toHaveValue('');
  await expect(page.locator('input[name=colour]')).toHaveValue('');
  expect(await disclosed(popup)).toEqual([]);
  await expectNothingLeaked(page);
});

test('a click on the form button right after the form moved is ignored', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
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
  await expect(email).not.toHaveValue('');
});

test('a button the page shifted does nothing', async ({ context, extensionId }) => {
  await setUpVault(context, extensionId);
  const page = await openFixture(context, site.origin);
  await expect.poll(() => buttonCount(page)).toBe(2);
  await page.waitForTimeout(SETTLE_MS);

  await page.evaluate(() =>
    document
      .querySelector(':root > div')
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

// Hostile pages written for one attack each.
async function servePage(html: string): Promise<FixtureServer> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html>${html}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

// The buttons are drawn and past their wait when this returns.
async function openPage(context: BrowserContext, html: string): Promise<Page> {
  const server = await servePage(html);
  const page = await openFixture(context, server.origin);
  await expect.poll(() => page.locator(':root > div').count()).toBe(1);
  await page.waitForTimeout(SETTLE_MS);
  await server.close();
  return page;
}

const SIGNUP = `<body style="margin:0">
  <form style="position:absolute;left:100px;top:100px;width:400px">
    <input required name="first-name"><br><input required type="email" name="email">
  </form>`;
const oneField = (label: string, name: string) =>
  `<body style="margin:0"><form style="margin:200px"><label>${label} <input name="${name}"></label></form>`;

async function openMenuOf(page: Page, selector: string) {
  const at = await layout(page, selector);
  await page.mouse.click(...center(at.button));
  await expect.poll(() => accessibleNames(page)).toContain('Identity Firewall');
  await page.waitForTimeout(SETTLE_MS);
  return at;
}

async function expectUntouched(page: Page, popup: Page): Promise<void> {
  await page.waitForTimeout(1000);
  for (const input of await page.locator('input').all()) await expect(input).toHaveValue('');
  expect(await disclosed(popup)).toEqual([]);
}

test('the page cannot define the host as its own element and reach the root', async ({
  context,
  extensionId,
}) => {
  await setUpVault(context, extensionId);
  const page = await openPage(
    context,
    `<script>window.reached = [];
    customElements.define('identity-firewall', class extends HTMLElement {
      constructor() { super(); window.reached.push(this.attachInternals().shadowRoot); }
    });</script>${SIGNUP}`,
  );
  expect(await page.evaluate('window.reached.length')).toBe(0);
  await expect
    .poll(() => page.evaluate(() => document.querySelector(':root > div')?.shadowRoot))
    .toBeNull();
});

test('a host moved into a wrapper of the page, scaled and faint, takes no click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);
  const corner = await formButton(page, 0);
  await page.evaluate(({ left, top }) => {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;
      opacity:.11;transform-origin:${left}px ${top}px;transform:scale(6,22)`;
    wrapper.append(document.querySelector(':root > div') as Element);
    document.body.append(wrapper);
    // Off again once the click is taken: the fields must not be covered by then.
    addEventListener('click', () => {
      wrapper.style.transform = 'none';
    });
  }, corner);
  await page.waitForTimeout(SETTLE_MS);

  await page.mouse.click(700, 400);
  await expectUntouched(page, popup);
});

test('a form button stretched from its own corner takes no click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);
  const corner = await formButton(page, 0);
  await page.evaluate(({ left, top }) => {
    const host = document.querySelector(':root > div') as HTMLElement;
    host.style.setProperty('transform-origin', `${left}px ${top}px`, 'important');
    host.style.setProperty('transform', 'scale(6, 22)', 'important');
    addEventListener('click', () => host.style.removeProperty('transform'));
  }, corner);
  await page.waitForTimeout(SETTLE_MS);

  await page.mouse.click(700, 400);
  await expectUntouched(page, popup);
});

test('a choice turned to the other side of its button takes no click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, oneField('E-mail', 'email'));
  const { button, item } = await openMenuOf(page, 'input');
  const [x, y] = center(button);
  // Half a turn about the button's centre: the button's box does not change.
  await page.evaluate(
    ([originX, originY]) => {
      const host = document.querySelector(':root > div') as HTMLElement;
      host.style.setProperty('transform-origin', `${originX}px ${originY}px`, 'important');
      host.style.setProperty('transform', 'rotate(180deg)', 'important');
    },
    [x, y],
  );
  await page.waitForTimeout(SETTLE_MS);

  const [itemX, itemY] = center(item(0));
  await page.mouse.click(2 * x - itemX, 2 * y - itemY);
  await expectUntouched(page, popup);
});

test('a faded <html> takes no click', async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);
  await page.evaluate(() => {
    document.documentElement.style.opacity = '0.5';
  });
  await page.waitForTimeout(SETTLE_MS);

  await page.mouse.click(...center(await formButton(page, 0)));
  await expectUntouched(page, popup);
});

// A button of the page over ours, gone the moment the pointer arrives, and a
// click right after.
async function clickAsUncovered(page: Page, box: Box): Promise<void> {
  await page.evaluate(({ left, top, width, height }) => {
    const cover = document.createElement('button');
    cover.textContent = 'Continue';
    cover.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${width}px;
      height:${height}px;z-index:2147483647`;
    cover.addEventListener('pointerenter', () => cover.remove());
    document.documentElement.append(cover);
  }, box);
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.move(...center(box));
  await page.waitForTimeout(60);
  await page.mouse.down();
  await page.mouse.up();
}

test('a form button uncovered as the pointer arrives takes no click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);

  await clickAsUncovered(page, await formButton(page, 0));
  await expectUntouched(page, popup);
});

test('a choice uncovered as the pointer arrives takes no click', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, oneField('E-mail', 'email'));
  const { item } = await openMenuOf(page, 'input');

  await clickAsUncovered(page, item(0));
  await expectUntouched(page, popup);
});

test('a field that turns into other data while its menu is open is not filled', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_PERSONAL_DATA', { nationalId: '529.982.247-25' });
  const page = await openPage(context, oneField('E-mail', 'email'));
  const { item } = await openMenuOf(page, 'input');
  expect(await accessibleNames(page)).toContain('E-mail');
  await page.locator('input').evaluate((el) => el.setAttribute('name', 'cpf'));

  await page.mouse.click(...center(item(0)));
  await expectUntouched(page, popup);
});

test('the menu names the data it would fill, whatever the page calls the field', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_PERSONAL_DATA', { nationalId: '529.982.247-25' });
  const page = await openPage(context, oneField('Nickname', 'cpf'));
  await openMenuOf(page, 'input');

  const names = await accessibleNames(page);
  expect(names).toContain('National ID');
  expect(names).toContain('Generated');
  expect(names).not.toContain('529.982.247-25');
});

test('a national ID field offers a fake value, and never the real one', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SET_PERSONAL_DATA', { nationalId: '529.982.247-25' });
  const page = await openPage(context, oneField('CPF', 'cpf'));
  const { item } = await openMenuOf(page, 'input');

  const names = await accessibleNames(page);
  expect(names).toContain('National ID');
  expect(names).not.toContain('Real');
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(item(0)));
  await expect(page.locator('input')).toHaveValue(/^000\.\d{3}\.\d{3}-\d{2}$/);
});

test("a form's fields cannot stop the buttons by taking the names of its methods", async ({
  context,
  extensionId,
}) => {
  await setUpVault(context, extensionId);
  const page = await openPage(
    context,
    `<body style="margin:60px"><form><input type="email" name="email"><input type="hidden" name="getBoundingClientRect">
    <input type="hidden" name="isConnected"><input type="hidden" name="checkVisibility"></form>`,
  );
  await expect.poll(() => buttonCount(page)).toBe(1);
  // The form's own button too: its box is read from the clobbered <form>.
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await openMenuOf(page, 'input[type=email]');
  await page.mouse.click(...center((await layout(page, 'input[type=email]')).item(0)));
  await expect(page.locator('input[type=email]')).not.toHaveValue('');
});

// The e-mail's built-in answer is an alias, and none is connected.
test('the form button writes fake values at once', async ({ context, extensionId }) => {
  await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);
  await page.mouse.click(...center(await formButton(page, 0)));
  const name = page.locator('input[name=first-name]');
  await expect(name).not.toHaveValue('');
  expect(await name.inputValue()).not.toBe(REAL_NAME);
});

test('saved custom fields change nothing the page can see', async ({ context, extensionId }) => {
  const popup = await setUpVault(context, extensionId);
  await send(popup, 'SAVE_CUSTOM_FIELD', { label: 'Passport', value: 'X1' });
  const page = await openPage(
    context,
    `<body style="margin:60px"><form><label>Passport <input name="passport"></label>
    <label>E-mail <input type="email" name="email"></label></form>`,
  );
  await expect.poll(() => buttonCount(page)).toBe(1);
});

test('a form put before the clicked one while the button asks is not filled', async ({
  context,
  extensionId,
}) => {
  const popup = await setUpVault(context, extensionId);
  const page = await openPage(context, SIGNUP);
  await page.evaluate(() => {
    // Bubbling reaches the window after the button's own listener has asked
    // background, and before the reply.
    addEventListener(
      'click',
      () => {
        const other = (document.forms[0] as HTMLFormElement).cloneNode(true) as HTMLFormElement;
        // Clear of the first one, which would otherwise cover it.
        other.style.top = '300px';
        document.body.prepend(other);
      },
      { once: true },
    );
  });

  await page.mouse.click(...center(await formButton(page, 0)));
  await expect(page.locator('form')).toHaveCount(2);
  await page.waitForTimeout(1500);
  for (const input of await page.locator('input').all()) await expect(input).toHaveValue('');
  expect(await disclosed(popup)).toEqual([]);
});

test('the report leaves out what is already ticked, typed or disabled', async ({
  context,
  extensionId,
}) => {
  await setUpVault(context, extensionId);
  const page = await openPage(
    context,
    `<body style="margin:60px"><form>
    <label>First name <input name="first-name"></label>
    <label>Accept terms <input type="checkbox" name="terms" required checked></label>
    <label>Favourite colour <input name="colour" required value="blue"></label>
    <label>Referral code <input name="referral" required disabled></label>
    <label>Favourite food <input name="food" required></label></form>`,
  );
  await page.mouse.click(...center(await formButton(page, 0)));
  await expect
    .poll(() => accessibleNames(page))
    .toContain('Required, fill by hand: Favourite food.');
});

// Generated and ID: no alias service is connected.
const MENU_OF_TWO = 2 * MENU_PADDING + HEADING_HEIGHT + 2 * ITEM_HEIGHT;

for (const [where, edge] of [
  ['top', 'top:0'],
  ['bottom', 'bottom:0'],
] as const) {
  test(`a full-width field at the ${where} of the window can be filled`, async ({
    context,
    extensionId,
  }) => {
    await setUpVault(context, extensionId);
    const page = await openPage(
      context,
      `<body style="margin:0"><form><input type="email" name="email" aria-label="E-mail"
      style="position:fixed;left:0;${edge};width:100%;height:30px;box-sizing:border-box"></form>`,
    );
    await expect.poll(() => buttonCount(page)).toBe(1);
    await page.waitForTimeout(SETTLE_MS);
    const { field, width, height } = await page.locator('input').evaluate((el) => ({
      field: el.getBoundingClientRect().toJSON() as Box,
      width: document.documentElement.clientWidth,
      height: innerHeight,
    }));
    const button = buttonBox(field, width);
    await page.mouse.click(...center(button));
    await page.waitForTimeout(SETTLE_MS);
    await page.mouse.click(...center(itemBox(menuOrigin(button, width, height, MENU_OF_TWO), 0)));
    await expect(page.locator('input')).not.toHaveValue('');
  });
}
