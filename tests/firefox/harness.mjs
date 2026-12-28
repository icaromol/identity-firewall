// Shared by the real-Firefox tests: starts Firefox with the zipped build
// installed, a local site to browse, and drives the toolbar popup. The click on
// the icon is what grants `activeTab`, so no permission is added for the test.
// Each test file runs in its own process and owns the browser `useBrowser`
// selects; a second profile comes from `startBrowser`.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { Builder, Origin } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { startFakeAddy } from './fakeAddy.mjs';

const root = path.join(import.meta.dirname, '../..');
const { name, version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf-8'));
const xpi = path.join(root, '.output', `${name}-${version}-firefox.zip`);

export const PASSPHRASE = 'correct horse battery staple';

export let driver;
export let addonId;
export let addy;
export let extensionUrl;

export function useBrowser(browser) {
  ({ driver, addonId, addy, extensionUrl } = browser);
}

// Serves `pages` by path and `fallback` for any other path.
export async function startSite(pages, fallback) {
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(pages[request.url] ?? fallback);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

// A Firefox whose every request outside this machine goes to the fake services;
// downloads are saved without asking into `downloadDir`.
export async function startBrowser({ downloadDir } = {}) {
  const fakeAddy = await startFakeAddy();
  const options = new firefox.Options().addArguments('-headless');
  options.setAcceptInsecureCerts(true);
  options.setPreference('network.proxy.type', 1);
  for (const scheme of ['http', 'ssl']) {
    options.setPreference(`network.proxy.${scheme}`, '127.0.0.1');
    options.setPreference(`network.proxy.${scheme}_port`, fakeAddy.proxyPort);
  }
  if (downloadDir) {
    options.setPreference('browser.download.folderList', 2);
    options.setPreference('browser.download.dir', downloadDir);
    options.setPreference('browser.download.useDownloadDir', true);
    options.setPreference('browser.helperApps.neverAsk.saveToDisk', 'application/json');
  }
  const webdriver = await new Builder()
    .forBrowser('firefox')
    .setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder().addArguments('--allow-system-access'))
    .build();
  const id = await webdriver.installAddon(xpi, true);

  await webdriver.setContext(firefox.Context.CHROME);
  const host = await webdriver.executeScript(
    'return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname',
    id,
  );
  await webdriver.setContext(firefox.Context.CONTENT);
  return {
    driver: webdriver,
    addonId: id,
    addy: fakeAddy,
    extensionUrl: `moz-extension://${host}/options.html`,
    async close() {
      await webdriver.quit();
      fakeAddy.close();
    },
  };
}

// Sends a message from the extension page the browser is on; returns its data.
export async function send(type, payload = {}, webdriver = driver) {
  const response = await webdriver.executeAsyncScript(
    'const [message, done] = arguments; window.browser.runtime.sendMessage(message).then(done);',
    { type, payload },
  );
  assert.equal(response.ok, true, `${type}: ${response.error}`);
  return response.data;
}

// A vault with the privacy statement accepted, set to never auto-lock.
export async function setUpVault(browser) {
  await browser.driver.get(browser.extensionUrl);
  await send('SET_APP_SETTINGS', { consentAccepted: true }, browser.driver);
  await send('CREATE_ROOT_IDENTITY', { passphrase: PASSPHRASE }, browser.driver);
  await send('SET_APP_SETTINGS', { autoLockSeconds: null }, browser.driver);
}

// Runs in the browser's own context, which reaches the toolbar and the popup.
export async function inBrowser(script, ...args) {
  await driver.setContext(firefox.Context.CHROME);
  try {
    return await driver.executeAsyncScript(script, ...args);
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

export async function openPopup() {
  await inBrowser(
    `const [id, done] = arguments;
    const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs');
    const { extension } = WebExtensionPolicy.getByID(id);
    ExtensionParent.apiManager.global.browserActionFor(extension).triggerAction(window);
    done();`,
    addonId,
  );
}

// The popup asks once, as it opens: the content script, which runs after the
// page's load, has to have reported the form by then.
export async function openPopupOnceReported() {
  await driver.sleep(500);
  await openPopup();
}

export function closePopup() {
  return inBrowser(
    `const [done] = arguments;
    document.querySelector('browser.webextension-popup-browser')?.closest('panel').hidePopup();
    done();`,
  );
}

// Evaluates `body` against the popup's document; null while there is no popup.
export function inPopup(body) {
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

export async function waitInPopup(body) {
  try {
    await driver.wait(() => inPopup(body), 15_000, body);
  } catch (error) {
    const text = await inPopup('return doc.body.innerText');
    throw new Error(`${error.message}\nthe popup shows: ${text}`);
  }
}

export const clickPopupButton = (label) =>
  inPopup(
    `[...doc.querySelectorAll('button')].find((button) => button.textContent.trim() === ${JSON.stringify(label)}).click();`,
  );

export function popupSize() {
  return inBrowser(
    `const [done] = arguments;
    const box = document.querySelector('browser.webextension-popup-browser').getBoundingClientRect();
    setTimeout(() => done([box.width, box.height]), 0);`,
  );
}

export const fieldValues = () =>
  driver.executeScript(
    "return Object.fromEntries([...document.querySelectorAll('input, select')].map((el) => [el.name, el.value]))",
  );

// WebDriver's pointer actions are trusted clicks, like the user's.
export const clickAt = ({ left, top, width, height }) =>
  driver
    .actions({ async: true })
    .move({
      x: Math.round(left + width / 2),
      y: Math.round(top + height / 2),
      origin: Origin.VIEWPORT,
    })
    .click()
    .perform();
