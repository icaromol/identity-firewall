// Filling with an identity (ADR-035): "ID" next to Real and Generated in the
// popup, in the menu beside a field and behind "Fill with ID Firewall". The
// default identity is used at once and named; with "Always ask" the user picks.
// A field the identity has not got is generated, the site keeps the identity it
// was given, and the page never sees the names of the identities.

import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import {
  type Box,
  buttonBox,
  formButtonBox,
  itemBox,
  menuOrigin,
} from '../../content/inPageLayout';
import { expect, test } from './fixtures/extension';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data: unknown }> };
    tabs: { query: (q: object) => Promise<{ url?: string }[]> };
  };
};

interface Persona {
  id: string;
  name: string;
  values: Record<string, string>;
}

interface LedgerEntry {
  disclosedFields: Record<string, string>;
  personas?: Record<string, { id: string; name: string }>;
}

const REAL_NAME = 'Fulana Real';
// Longer than the 500 ms a button or menu must stay still before a click counts.
const SETTLE_MS = 700;

// The popup needs the site tab's URL, granted by 'activeTab' on a toolbar click
// that Playwright cannot perform; a host permission stands in for it.
test.use({
  // biome-ignore lint/correctness/noEmptyPattern: required by Playwright
  extensionPath: async ({}, use) => {
    const copy = await mkdtemp(path.join(tmpdir(), 'idfw-e2e-'));
    await cp(path.join(import.meta.dirname, '../../.output/chrome-mv3'), copy, { recursive: true });
    const manifestPath = path.join(copy, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf-8'));
    manifest.host_permissions = ['http://127.0.0.1/*'];
    await writeFile(manifestPath, JSON.stringify(manifest));
    await use(copy);
  },
});

// Website: an identity has none, so it is generated.
const SIGNUP = `<!doctype html><body style="margin:0">
  <form style="position:absolute;left:100px;top:100px;width:400px">
    <label>First name <input required name="first-name"></label><br>
    <label>Last name <input required name="last-name"></label><br>
    <label>E-mail <input required type="email" name="email"></label><br>
    <label>Website <input required name="website"></label>
  </form>`;

let origin = '';
let close: () => void = () => {};
test.beforeAll(async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(SIGNUP);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  close = () => {
    server.closeAllConnections();
    server.close();
  };
});
test.afterAll(() => close());

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

async function setUp(context: BrowserContext, extensionId: string): Promise<Page> {
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extensionId}/popup.html`);
  await setup.getByPlaceholder('Choose a passphrase').fill('correct horse battery staple');
  await setup.getByPlaceholder('Repeat the passphrase').fill('correct horse battery staple');
  await setup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(setup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  // The log is on so the leak check below also covers what it records.
  await send(setup, 'SET_APP_SETTINGS', { autoLockSeconds: null, logLevel: 'debug' });
  await send(setup, 'SET_PERSONAL_DATA', { firstName: REAL_NAME });
  return setup;
}

async function createPersona(setup: Page, name: string, country = 'US'): Promise<Persona> {
  const data = (await send(setup, 'CREATE_PERSONA', { name, country })) as {
    personas: Persona[];
  };
  const persona = data.personas.find((p) => p.name === name);
  if (!persona) throw new Error(`${name} was not created`);
  return persona;
}

async function openSite(context: BrowserContext, setup: Page): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin);
  await expect.poll(() => send(setup, 'GET_ORIGIN_STATE', { origin })).not.toBeNull();
  return page;
}

async function openPopup(context: BrowserContext, extensionId: string): Promise<Page> {
  const popup = await context.newPage();
  await popup.addInitScript((target) => {
    const { tabs } = (globalThis as unknown as ChromeApi).chrome;
    const query = tabs.query.bind(tabs);
    tabs.query = async () => (await query({})).filter((tab) => tab.url?.startsWith(target));
  }, origin);
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  return popup;
}

async function ledger(setup: Page): Promise<LedgerEntry[]> {
  const { entries } = (await send(setup, 'GET_ALL_EXPOSURE')) as { entries: LedgerEntry[] };
  return entries.filter((entry) => Object.keys(entry.disclosedFields).length > 0);
}

// The names are in no part of the page its scripts can read, and in nothing stored
// outside the vault's encrypted tiers.
async function expectNamesHidden(page: Page, setup: Page, names: string[]): Promise<void> {
  const html = await page.evaluate(() => document.documentElement.outerHTML);
  const logs = JSON.stringify(await send(setup, 'GET_LOGS'));
  for (const name of names) {
    expect(html).not.toContain(name);
    expect(logs).not.toContain(name);
  }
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

const center = (box: Box): [number, number] => [box.left + box.width / 2, box.top + box.height / 2];

async function fieldMenu(page: Page, name: string) {
  const { field, width } = await page.locator(`input[name=${name}]`).evaluate((el) => ({
    field: el.getBoundingClientRect().toJSON() as Box,
    width: document.documentElement.clientWidth,
  }));
  const button = buttonBox(field, width);
  return { button, item: (index: number) => itemBox(menuOrigin(button, width), index) };
}

async function formMenu(page: Page) {
  const { form, width } = await page.locator('form').evaluate((el) => ({
    form: el.getBoundingClientRect().toJSON() as Box,
    width: document.documentElement.clientWidth,
  }));
  const button = formButtonBox(form, width);
  return { button, item: (index: number) => itemBox(menuOrigin(button, width), index) };
}

// Waits for the menu to stand still, then clicks the row.
async function clickRow(page: Page, box: Box): Promise<void> {
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.click(...center(box));
}

const value = (page: Page, name: string) => page.locator(`input[name=${name}]`);

test('in the popup, ID fills every field from the default identity and the Dashboard names it', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  const shopping = await createPersona(setup, 'Shopping');
  await send(setup, 'SET_DEFAULT_PERSONA', { id: shopping.id });
  await send(setup, 'SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'persona' });
  const page = await openSite(context, setup);

  const popup = await openPopup(context, extensionId);
  const rows = popup.getByTestId('request-field').locator('select');
  await expect(rows.locator('option:checked')).toHaveText(['ID', 'ID', 'ID', 'ID']);
  await expect(rows.first().locator('option')).toHaveText([
    'Choose…',
    'Real',
    'Generated',
    'ID',
    'Nothing',
  ]);
  await expect(popup.getByLabel('Identity', { exact: true }).locator('option:checked')).toHaveText(
    'Shopping',
  );
  await popup.getByRole('button', { name: 'Fill 4 fields' }).click();

  await expect(value(page, 'first-name')).toHaveValue(shopping.values.firstName as string);
  await expect(value(page, 'last-name')).toHaveValue(shopping.values.lastName as string);
  await expect(value(page, 'email')).toHaveValue(shopping.values.email as string);
  await expect(value(page, 'website')).not.toHaveValue('');
  expect(await ledger(setup)).toEqual([
    expect.objectContaining({
      disclosedFields: {
        firstName: 'persona',
        lastName: 'persona',
        email: 'persona',
        website: 'synthetic',
      },
      personas: {
        firstName: { id: shopping.id, name: 'Shopping' },
        lastName: { id: shopping.id, name: 'Shopping' },
        email: { id: shopping.id, name: 'Shopping' },
      },
    }),
  ]);
  await expectNamesHidden(page, setup, ['Shopping']);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const card = options.getByTestId('exposure-site').filter({ hasText: origin });
  await expect(card.getByTestId('chip')).toHaveText([
    'ID "Shopping": first name, last name, e-mail',
    'Generated: website',
  ]);
});

test('with Always ask the popup picks the identity, and the site keeps it', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  await createPersona(setup, 'Shopping');
  const travel = await createPersona(setup, 'Travel', 'GB');
  const page = await openSite(context, setup);

  const popup = await openPopup(context, extensionId);
  await popup.getByLabel('First name', { exact: true }).selectOption({ label: 'ID' });
  const identity = popup.getByLabel('Identity', { exact: true });
  await expect(identity).toHaveValue('');
  await expect(identity.locator('option')).toHaveText(['Choose…', 'Shopping', 'Travel']);
  await identity.selectOption({ label: 'Travel' });
  await popup.getByRole('button', { name: /^Fill \d+ fields?$/ }).click();
  await expect(value(page, 'first-name')).toHaveValue(travel.values.firstName as string);

  // Next time the site gets Travel again, not a choice.
  const again = await openPopup(context, extensionId);
  await again.getByLabel('Last name', { exact: true }).selectOption({ label: 'ID' });
  await expect(again.getByLabel('Identity', { exact: true }).locator('option:checked')).toHaveText(
    'Travel',
  );
});

test('beside a field, ID fills from the default identity and names it only in the menu', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  const shopping = await createPersona(setup, 'Shopping');
  await send(setup, 'SET_DEFAULT_PERSONA', { id: shopping.id });
  const page = await openSite(context, setup);
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await page.waitForTimeout(SETTLE_MS);

  const { button, item } = await fieldMenu(page, 'first-name');
  await page.mouse.click(...center(button));
  // Generated, then ID with the identity's name under it.
  await expect.poll(() => accessibleNames(page)).toContain('Shopping');
  await clickRow(page, item(1));

  await expect(value(page, 'first-name')).toHaveValue(shopping.values.firstName as string);
  await expect(value(page, 'last-name')).toHaveValue('');
  await expect
    .poll(() => ledger(setup))
    .toEqual([
      expect.objectContaining({
        disclosedFields: { firstName: 'persona' },
        personas: { firstName: { id: shopping.id, name: 'Shopping' } },
      }),
    ]);
  await expectNamesHidden(page, setup, ['Shopping']);
});

test('beside a field with Always ask, ID shows one identity at a time to pick from', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  await createPersona(setup, 'Shopping');
  const travel = await createPersona(setup, 'Travel', 'FR');
  const page = await openSite(context, setup);
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await page.waitForTimeout(SETTLE_MS);

  const { button, item } = await fieldMenu(page, 'first-name');
  await page.mouse.click(...center(button));
  await expect.poll(() => accessibleNames(page)).toContain('ID');
  expect(await accessibleNames(page)).not.toContain('Shopping');
  await clickRow(page, item(1));

  await expect.poll(() => accessibleNames(page)).toContain('Shopping');
  expect(await accessibleNames(page)).toContain('Another identity');
  expect(await accessibleNames(page)).not.toContain('Travel');
  await clickRow(page, item(1));
  await expect.poll(() => accessibleNames(page)).toContain('Travel');
  await clickRow(page, item(0));

  await expect(value(page, 'first-name')).toHaveValue(travel.values.firstName as string);
  await expectNamesHidden(page, setup, ['Shopping', 'Travel']);
});

test('Fill with ID Firewall asks which identity under Always ask, then fills the form from it', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  const shopping = await createPersona(setup, 'Shopping', 'DE');
  await send(setup, 'SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'persona' });
  const page = await openSite(context, setup);
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await page.waitForTimeout(SETTLE_MS);

  const { button, item } = await formMenu(page);
  await page.mouse.click(...center(button));
  await expect.poll(() => accessibleNames(page)).toContain('Which identity?');
  expect(await accessibleNames(page)).toContain('Shopping');
  for (const name of ['first-name', 'last-name', 'email', 'website']) {
    await expect(value(page, name)).toHaveValue('');
  }
  await clickRow(page, item(0));

  await expect(value(page, 'first-name')).toHaveValue(shopping.values.firstName as string);
  await expect(value(page, 'last-name')).toHaveValue(shopping.values.lastName as string);
  await expect(value(page, 'email')).toHaveValue(shopping.values.email as string);
  await expect(value(page, 'website')).not.toHaveValue('');
  await expectNamesHidden(page, setup, ['Shopping']);
});

test('with no identity yet, ID writes nothing and says to create one', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  const page = await openSite(context, setup);
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await page.waitForTimeout(SETTLE_MS);

  const { button, item } = await fieldMenu(page, 'first-name');
  await page.mouse.click(...center(button));
  await expect.poll(() => accessibleNames(page)).toContain('ID');
  await clickRow(page, item(1));
  await expect.poll(() => accessibleNames(page)).toContain('No identity yet');
  await clickRow(page, item(0));

  await page.waitForTimeout(1000);
  await expect(value(page, 'first-name')).toHaveValue('');
  expect(await ledger(setup)).toEqual([]);
});

// Measures the two drawn lines of every menu row, through the closed shadow root.
async function menuRows(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    type Node = {
      nodeId: number;
      nodeName: string;
      attributes?: string[];
      children?: Node[];
      shadowRoots?: Node[];
    };
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const items: Node[] = [];
    const walk = (node: Node) => {
      if (node.nodeName === 'BUTTON' && node.attributes?.includes('menuitem')) items.push(node);
      for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) walk(child);
    };
    walk(root);
    return await Promise.all(
      items.map(async ({ nodeId }) => {
        const { object } = await cdp.send('DOM.resolveNode', { nodeId });
        const { result } = await cdp.send('Runtime.callFunctionOn', {
          objectId: object.objectId as string,
          returnByValue: true,
          functionDeclaration: `function () {
            const row = this.getBoundingClientRect();
            return {
              label: this.getAttribute('aria-label'),
              about: this.getAttribute('aria-description'),
              height: row.height,
              lines: [...this.children].map((line) => {
                const shown = line.lastElementChild;
                const box = shown.getBoundingClientRect();
                return {
                  height: box.height,
                  inside: box.top >= row.top && box.bottom <= row.bottom && box.right <= row.right,
                  cut: shown.scrollWidth > shown.clientWidth,
                };
              }),
            };
          }`,
        });
        return result.value as {
          label: string;
          about: string;
          height: number;
          lines: { height: number; inside: boolean; cut: boolean }[];
        };
      }),
    );
  } finally {
    await cdp.detach();
  }
}

test('a long identity name is cut to one line in the menu, and kept whole for readers', async ({
  context,
  extensionId,
}) => {
  const setup = await setUp(context, extensionId);
  const name = 'Shopping under another name '.repeat(4).slice(0, 100).trim();
  const long = await createPersona(setup, name);
  await send(setup, 'SET_DEFAULT_PERSONA', { id: long.id });
  const page = await openSite(context, setup);
  await expect.poll(() => accessibleNames(page)).toContain('Fill with ID Firewall');
  await page.waitForTimeout(SETTLE_MS);

  const { button } = await fieldMenu(page, 'first-name');
  await page.mouse.click(...center(button));
  await expect.poll(() => menuRows(page)).toHaveLength(2);
  const [generated, id] = await menuRows(page);
  expect(id?.about).toBe(name);
  expect(id?.height).toBe(generated?.height);
  expect(id?.lines.map((line) => line.cut)).toEqual([false, true]);
  // The other descriptions still fit whole.
  expect(generated?.lines.map((line) => line.cut)).toEqual([false, false]);
  for (const line of [...(generated?.lines ?? []), ...(id?.lines ?? [])]) {
    expect(line.inside).toBe(true);
    expect(line.height).toBeLessThan(20);
  }
});
