// The real Firefox build in a real Firefox, driven through the toolbar popup:
// the click on the icon is what grants `activeTab`, so no permission is added
// for the test. Run with `pnpm test:firefox`; Selenium downloads Firefox and
// geckodriver on the first run unless they are already installed.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Builder, Origin } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { buttonBox, itemBox, menuOrigin } from '../../content/inPageLayout.ts';
import { ALIAS, startFakeAddy } from './fakeAddy.mjs';

const root = path.join(import.meta.dirname, '../..');
const { name, version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf-8'));
const xpi = path.join(root, '.output', `${name}-${version}-firefox.zip`);
const REAL_NAME = 'Fulana Sintetica';
const REAL_EMAIL = 'fulana@example.com';

let driver;
let server;
let site;
let addonId;
let addy;
let extensionUrl;

// Runs in the browser's own context, which reaches the toolbar and the popup.
async function inBrowser(script, ...args) {
  await driver.setContext(firefox.Context.CHROME);
  try {
    return await driver.executeAsyncScript(script, ...args);
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

async function openPopup() {
  await inBrowser(
    `const [id, done] = arguments;
    const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
    const { extension } = WebExtensionPolicy.getByID(id);
    ExtensionParent.apiManager.global.browserActionFor(extension).triggerAction(window);
    done();`,
    addonId,
  );
}

// Evaluates `body` against the popup's document; null while there is no popup.
function inPopup(body) {
  return inBrowser(
    `const [body, done] = arguments;
    const popup = document.querySelector('browser.webextension-popup-browser');
    if (!popup?.messageManager) return done(null);
    const reply = 'e2e' + Math.random();
    const listener = ({ data }) => {
      popup.messageManager.removeMessageListener(reply, listener);
      done(data);
    };
    popup.messageManager.addMessageListener(reply, listener);
    const code = 'sendAsyncMessage("' + reply + '", (() => { const doc = content.document;' + body + '})())';
    popup.messageManager.loadFrameScript('data:,' + encodeURIComponent(code), false);
    setTimeout(() => done(null), 1000);`,
    body,
  );
}

const waitInPopup = (body) => driver.wait(() => inPopup(body), 15_000, body);

function popupSize() {
  return inBrowser(
    `const [done] = arguments;
    const box = document.querySelector('browser.webextension-popup-browser').getBoundingClientRect();
    setTimeout(() => done([box.width, box.height]), 0);`,
  );
}

async function send(type, payload = {}) {
  const response = await driver.executeAsyncScript(
    'const [message, done] = arguments; window.browser.runtime.sendMessage(message).then(done);',
    { type, payload },
  );
  assert.equal(response.ok, true, `${type}: ${response.error}`);
}

const fieldValues = () =>
  driver.executeScript(
    "return Object.fromEntries([...document.querySelectorAll('input, select')].map((el) => [el.name, el.value]))",
  );

before(async () => {
  const html = await readFile(path.join(import.meta.dirname, 'signup.html'), 'utf-8');
  server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  site = `http://127.0.0.1:${server.address().port}/`;

  // Every request Firefox makes outside this machine goes to the fake addy.io.
  addy = await startFakeAddy();
  const options = new firefox.Options().addArguments('-headless');
  options.setAcceptInsecureCerts(true);
  options.setPreference('network.proxy.type', 1);
  for (const scheme of ['http', 'ssl']) {
    options.setPreference(`network.proxy.${scheme}`, '127.0.0.1');
    options.setPreference(`network.proxy.${scheme}_port`, addy.proxyPort);
  }
  driver = await new Builder()
    .forBrowser('firefox')
    .setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder().addArguments('--allow-system-access'))
    .build();
  addonId = await driver.installAddon(xpi, true);

  await driver.setContext(firefox.Context.CHROME);
  const host = await driver.executeScript(
    'return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname',
    addonId,
  );
  await driver.setContext(firefox.Context.CONTENT);
  extensionUrl = `moz-extension://${host}/options.html`;
  await driver.get(extensionUrl);
  await send('SET_APP_SETTINGS', { consentAccepted: true });
  await send('CREATE_ROOT_IDENTITY', { passphrase: 'correct horse battery staple' });
  await send('SET_APP_SETTINGS', { autoLockSeconds: null });
  await send('SET_PERSONAL_DATA', { firstName: REAL_NAME, email: REAL_EMAIL });
  await send('SET_POLICY', { scope: { kind: 'global' }, fieldType: 'firstName', action: 'real' });

  await driver.get(site);
  await openPopup();
  await waitInPopup("return doc.body.innerText.includes('Submit will fill')");
});

after(async () => {
  await driver?.quit();
  server?.close();
  addy?.close();
});

test('the popup keeps its size when the addy.io box opens', async () => {
  const size = await popupSize();

  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('email')).querySelector('select');
    select.value = 'alias';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await waitInPopup('return !!doc.querySelector(\'[data-testid="addy-connect"]\')');
  // The popup resizes a moment after its content does.
  await driver.sleep(500);

  assert.deepEqual(await popupSize(), size);
});

test('Submit fills the name, a fake required company, and leaves the country alone', async () => {
  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('email')).querySelector('select');
    select.value = 'synthetic';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await inPopup(
    `[...doc.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Submit').click();`,
  );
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
  await inBrowser(
    `const [done] = arguments;
    document.querySelector('browser.webextension-popup-browser')?.closest('panel').hidePopup();
    done();`,
  );
  await driver.get(site);
  await openPopup();
  await waitInPopup("return doc.body.innerText.includes('Submit will fill')");
}

const chooseAliasAndSubmit = async () => {
  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('email')).querySelector('select');
    select.value = 'alias';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await inPopup(
    `[...doc.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Submit').click();`,
  );
};

test('with addy.io connected, a refused alias leaves only the e-mail empty', async () => {
  // The permission prompt cannot be answered by automation: granted directly.
  await inBrowser(
    `const [id, done] = arguments;
    const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    ExtensionPermissions.add(id, { permissions: [], origins: ['https://app.addy.io/*'] }, WebExtensionPolicy.getByID(id).extension).then(() => done());`,
    addonId,
  );
  await driver.get(extensionUrl);
  await send('ADDY_CONNECT', { apiKey: 'synthetic-key' });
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
  await inPopup(
    `[...doc.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Submit').click();`,
  );
  await waitInPopup(`const box = doc.querySelector('[role="alert"]');
    return !!box && box.innerText.includes('Nothing was filled');`);

  assert.equal(await inPopup("return doc.body.innerText.includes('Applied.')"), false);
  assert.equal((await fieldValues())['first-name'], '');
});

// WebDriver's pointer actions are trusted clicks, like the user's.
const clickAt = ({ left, top, width, height }) =>
  driver
    .actions({ async: true })
    .move({
      x: Math.round(left + width / 2),
      y: Math.round(top + height / 2),
      origin: Origin.VIEWPORT,
    })
    .click()
    .perform();

test('the button beside a field fills it on real clicks, never on the page’s own', async () => {
  await inBrowser(
    `const [done] = arguments;
    document.querySelector('browser.webextension-popup-browser')?.closest('panel').hidePopup();
    done();`,
  );
  await driver.get(site);
  await driver.wait(
    () => driver.executeScript("return !!document.querySelector('identity-firewall')"),
    15_000,
  );
  // Longer than the half second a button must stay still before a click counts.
  await driver.sleep(700);
  await driver.executeScript(`const host = document.querySelector('identity-firewall');
    host.click();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));`);
  assert.equal(
    await driver.executeScript("return document.querySelector('identity-firewall').shadowRoot"),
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

  await driver.wait(async () => (await fieldValues())['first-name'] === REAL_NAME, 15_000);
  const values = await fieldValues();
  assert.equal(values.email, '');
  assert.equal(values['company-name'], '');
});
