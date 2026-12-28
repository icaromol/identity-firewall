// The popup, the buttons in the page and addy.io aliases, in a real Firefox.
// Run with `pnpm test:firefox`; Selenium downloads Firefox and geckodriver on
// the first run unless they are already installed.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Origin } from 'selenium-webdriver';
import { buttonBox, formButtonBox, itemBox, menuOrigin } from '../../content/inPageLayout.ts';
import { ALIAS } from './fakeAddy.mjs';
import {
  addonId,
  addy,
  clickAt,
  closePopup,
  driver,
  extensionUrl,
  fieldValues,
  inBrowser,
  inPopup,
  openPopupOnceReported,
  popupSize,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
  waitInPopup,
} from './harness.mjs';

const REAL_NAME = 'Fulana Sintetica';
const REAL_EMAIL = 'fulana@example.com';

// Hostile pages of the in-page buttons (ADR-029).
const FORM_PAGE = `<!doctype html><body style="margin:0">
<form style="position:absolute;left:100px;top:100px;width:400px">
<input name="first-name"><br><input required name="last-name"><br><input type="email" name="email"></form>`;
const PAGES = {
  '/form': FORM_PAGE,
  '/define': `<!doctype html><script>
    customElements.define('identity-firewall', class extends HTMLElement {
      constructor() {
        super();
        document.documentElement.dataset.reached = String(!!this.attachInternals().shadowRoot);
      }
    });</script>${FORM_PAGE}`,
};

let browser;
let server;
let site;

// The popup's main button, named after the number of fields it fills.
const clickFill = () =>
  inPopup(
    `[...doc.querySelectorAll('button')].find((button) => /^Fill (\\d+ fields?|nothing)$/.test(button.textContent.trim())).click();`,
  );

before(async () => {
  const html = await readFile(path.join(import.meta.dirname, 'signup.html'), 'utf-8');
  server = await startSite(PAGES, html);
  site = server.url;

  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);
  await send('SET_PERSONAL_DATA', { firstName: REAL_NAME, email: REAL_EMAIL });
  await send('SET_POLICY', { scope: { kind: 'global' }, fieldType: 'firstName', action: 'real' });

  await driver.get(site);
  await openPopupOnceReported();
  await waitInPopup("return doc.body.innerText.includes('fields found')");
});

after(async () => {
  await browser?.close();
  server?.close();
});

test('the popup keeps its size when the addy.io box opens', async () => {
  const size = await popupSize();

  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('E-mail')).querySelector('select');
    select.value = 'alias';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await waitInPopup('return !!doc.querySelector(\'[data-testid="alias-connect"]\')');
  // The popup resizes a moment after its content does.
  await driver.sleep(500);

  assert.deepEqual(await popupSize(), size);
});

test('Submit fills the name and a fake company, and keeps the chosen country', async () => {
  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('E-mail')).querySelector('select');
    select.value = 'synthetic';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await clickFill();
  await waitInPopup("return doc.body.innerText.includes('Applied.')");

  const values = await fieldValues();
  assert.equal(values['first-name'], REAL_NAME);
  assert.match(values.email, /@example\.invalid$/);
  // A required field with no rule starts on a fake value (ADR-027).
  assert.notEqual(values['company-name'], '');
  assert.equal(values.country, 'Brazil');
});

// The toolbar popup, opened on a freshly loaded signup page.
async function reopenOnSite() {
  await closePopup();
  await driver.get(site);
  await openPopupOnceReported();
  await waitInPopup("return doc.body.innerText.includes('fields found')");
}

const chooseAliasAndSubmit = async () => {
  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('E-mail')).querySelector('select');
    select.value = 'alias';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await clickFill();
};

test('Configuration follows the addy.io permission being granted and removed elsewhere', async () => {
  await driver.get(extensionUrl);
  const shown = (text) =>
    driver.wait(
      () => driver.executeScript('return document.body.innerText.includes(arguments[0])', text),
      15_000,
    );
  await driver.wait(
    () =>
      driver.executeScript(`const tab = [...document.querySelectorAll('button')].find(
        (button) => button.textContent.trim() === 'Settings');
      tab?.click();
      return !!tab;`),
    15_000,
  );
  await shown('Authorise access to app.addy.io');

  const change = (method) =>
    inBrowser(
      `const [id, method, done] = arguments;
      const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
      ExtensionPermissions[method](id, { permissions: [], origins: ['https://app.addy.io/*'], data_collection: ['authenticationInfo', 'browsingActivity'] }, WebExtensionPolicy.getByID(id).extension).then(() => done());`,
      addonId,
      method,
    );
  await change('add');
  await shown('The extension may reach app.addy.io.');
  await change('remove');
  await shown('Authorise access to app.addy.io');
});

test('with addy.io connected, a refused alias leaves only the e-mail empty', async () => {
  // The permission prompt cannot be answered by automation: granted directly.
  await inBrowser(
    `const [id, done] = arguments;
    const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    ExtensionPermissions.add(id, { permissions: [], origins: ['https://app.addy.io/*'], data_collection: ['authenticationInfo', 'browsingActivity'] }, WebExtensionPolicy.getByID(id).extension).then(() => done());`,
    addonId,
  );
  await driver.get(extensionUrl);
  await send('ALIAS_CONNECT', { provider: 'addy', apiKey: 'synthetic-key' });
  addy.createStatus = 403;

  await reopenOnSite();
  await chooseAliasAndSubmit();
  await waitInPopup(`const box = doc.querySelector('[role="alert"]');
    if (!box) return false;
    const { top, bottom } = box.getBoundingClientRect();
    return box.innerText.includes('addy.io refused this request') &&
      box.innerText.includes('e-mail field was not filled') &&
      top >= 0 && bottom <= content.innerHeight;`);

  const values = await fieldValues();
  assert.equal(values['first-name'], REAL_NAME);
  assert.equal(values.email, '');
});

test('with addy.io connected, Submit fills the alias', async () => {
  addy.createStatus = 201;

  await reopenOnSite();
  await chooseAliasAndSubmit();
  await waitInPopup("return doc.body.innerText.includes('Applied.')");

  const values = await fieldValues();
  assert.equal(values['first-name'], REAL_NAME);
  assert.equal(values.email, ALIAS);
  assert.ok(addy.calls.includes('POST /aliases'));
});

test('Submit on a page that hid the form says nothing was filled', async () => {
  await reopenOnSite();
  await driver.executeScript("document.forms[0].style.opacity = '0'");
  await clickFill();
  await waitInPopup(`const box = doc.querySelector('[role="alert"]');
    return !!box && box.innerText.includes('Nothing was filled');`);

  assert.equal(await inPopup("return doc.body.innerText.includes('Applied.')"), false);
  assert.equal((await fieldValues())['first-name'], '');
});

test('the button beside a field fills it on real clicks, never on the page’s own', async () => {
  await closePopup();
  await driver.get(site);
  await driver.wait(
    () => driver.executeScript("return !!document.querySelector(':root > div')"),
    15_000,
  );
  // Longer than the half second a button must stay still before a click counts.
  await driver.sleep(700);
  await driver.executeScript(`const host = document.querySelector(':root > div');
    host.click();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));`);
  assert.equal(
    await driver.executeScript("return document.querySelector(':root > div').shadowRoot"),
    null,
  );
  await driver.sleep(700);
  assert.equal((await fieldValues())['first-name'], '');

  const { field, width } = await driver.executeScript(
    `const { left, top, width, height } = document.querySelector('[name=first-name]').getBoundingClientRect();
    return { field: { left, top, width, height }, width: document.documentElement.clientWidth };`,
  );
  const button = buttonBox(field, width);
  await clickAt(button);
  await driver.sleep(700);
  await clickAt(itemBox(menuOrigin(button, width), 0));

  // The first choice is Generated: there is no Real, whatever the stored rule says.
  await driver.wait(async () => (await fieldValues())['first-name'] !== '', 15_000);
  const values = await fieldValues();
  assert.notEqual(values['first-name'], REAL_NAME);
  assert.equal(values.email, '');
  assert.equal(values['company-name'], '');
});

// Loads one of PAGES and waits for the buttons to be drawn and settled.
async function openHostile(route) {
  await driver.get(new URL(route, site).href);
  await driver.wait(
    () => driver.executeScript("return !!document.querySelector(':root > div')"),
    15_000,
  );
  await driver.sleep(700);
  const width = await driver.executeScript('return document.documentElement.clientWidth');
  const form = await driver.executeScript(
    `const { left, top, width, height } = document.forms[0].getBoundingClientRect();
    return { left, top, width, height };`,
  );
  return formButtonBox(form, width);
}

async function assertUntouched() {
  await driver.sleep(1000);
  assert.deepEqual(await fieldValues(), { 'first-name': '', 'last-name': '', email: '' });
}

test('the form button fills a plain page, leaving a real rule empty', async () => {
  // First name has a Real rule (set above); a fake last name shows the click counted.
  await clickAt(await openHostile('/form'));
  await driver.wait(async () => (await fieldValues())['last-name'] !== '', 15_000);
  assert.equal((await fieldValues())['first-name'], '');
});

test('the page cannot define the host as its own element', async () => {
  await openHostile('/define');
  assert.equal(
    await driver.executeScript('return document.documentElement.dataset.reached ?? null'),
    null,
  );
});

test('a host wrapped, scaled and faint takes no click', async () => {
  const { left, top } = await openHostile('/form');
  await driver.executeScript(
    `const [left, top] = arguments;
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;' +
      'opacity:.11;transform-origin:' + left + 'px ' + top + 'px;transform:scale(5,12)';
    wrapper.append(document.querySelector(':root > div'));
    document.body.append(wrapper);
    // Off again once the click is taken: the fields must not be covered by then.
    addEventListener('click', () => { wrapper.style.transform = 'none'; });`,
    left,
    top,
  );
  await driver.sleep(700);
  await clickAt({ left: 700, top: 300, width: 0, height: 0 });
  await assertUntouched();
});

test('a form button uncovered as the pointer arrives takes no click', async () => {
  const box = await openHostile('/form');
  await driver.executeScript(
    `const [box] = arguments;
    const cover = document.createElement('button');
    cover.textContent = 'Continue';
    cover.style.cssText = 'position:fixed;z-index:2147483647;left:' + box.left + 'px;top:' +
      box.top + 'px;width:' + box.width + 'px;height:' + box.height + 'px';
    cover.addEventListener('pointerenter', () => cover.remove());
    document.documentElement.append(cover);`,
    box,
  );
  await driver.sleep(700);
  const x = Math.round(box.left + box.width / 2);
  const y = Math.round(box.top + box.height / 2);
  await driver.actions({ async: true }).move({ x, y, origin: Origin.VIEWPORT }).perform();
  await driver.sleep(60);
  await driver.actions({ async: true }).click().perform();
  await assertUntouched();
});
