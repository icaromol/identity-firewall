// The Dashboard, saving a login, backup and auto-lock, in a real Firefox, with
// synthetic data only. Run with `pnpm test:firefox`.

import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { By, Select } from 'selenium-webdriver';
import {
  clickPopupButton,
  closePopup,
  driver,
  extensionUrl,
  openPopupOnceReported,
  PASSPHRASE,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
  waitInPopup,
} from './harness.mjs';

const LOGIN_PAGE = `<!doctype html><body>
<form onsubmit="return false">
<input type="email" name="email" required>
<input type="password" name="password" required>
<button type="submit">Sign in</button></form>`;
const USERNAME = 'fulana@example.com';
const PASSWORD = 'synthetic-pass-4711';
const FILE_PASSPHRASE = 'backup passphrase 123';
const OTHER_ORIGIN = 'https://other.example.com';
const OTHER_USERNAME = 'beltrano@example.com';
const OTHER_PASSWORD = 'synthetic-other-9082';

let browser;
let other;
let server;
let downloads;
let origin;

before(async () => {
  server = await startSite({}, LOGIN_PAGE);
  origin = new URL(server.url).origin;
  downloads = await mkdtemp(path.join(tmpdir(), 'formmask-downloads-'));

  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);

  other = await startBrowser({ downloadDir: downloads });
  await setUpVault(other);
});

after(async () => {
  await browser?.close();
  await other?.close();
  server?.close();
});

// textContent, not innerText: some labels are upper-cased by the stylesheet.
async function shown(text, webdriver = driver) {
  try {
    await webdriver.wait(
      () =>
        webdriver.executeScript('return document.body.textContent.includes(arguments[0])', text),
      15_000,
    );
  } catch (error) {
    const page = await webdriver.executeScript('return document.body.textContent');
    throw new Error(`"${text}" never shown: ${page.replace(/\s+/g, ' ')}`, { cause: error });
  }
}

const button = (label, webdriver = driver) =>
  webdriver.wait(
    async () =>
      (await webdriver.findElements(By.xpath(`//button[normalize-space()="${label}"]`)))[0],
    15_000,
    `no "${label}" button`,
  );

// A profile input, by the text of the label around it.
const labelled = (label) =>
  driver.findElement(By.xpath(`//label[normalize-space()="${label}"]/input`));

async function fill(label, value) {
  const field = await labelled(label);
  await field.clear();
  await field.sendKeys(value);
}

const openTab = async (label, webdriver = driver) => (await button(label, webdriver)).click();

const input = (selector, webdriver = driver) => webdriver.findElement(By.css(selector));

async function type(selector, value, webdriver = driver) {
  const field = await input(selector, webdriver);
  await field.clear();
  await field.sendKeys(value);
}

test('the Dashboard opens every tab and saves personal data', async () => {
  await driver.get(extensionUrl);
  await shown('Who knows what');

  await openTab('Backup');
  await shown('Export backup');
  // Nothing differs yet, so there is no such tab.
  const differences = By.xpath('//button[contains(.,"Resolve differences")]');
  assert.equal((await driver.findElements(differences)).length, 0);
  await openTab('Settings');
  await shown('Auto-lock after');

  await openTab('Personal data');
  await fill('First name', 'Fulana');
  await fill('E-mail', USERNAME);
  await fill('Phone', '+55 11 90000-0000');
  await (await button('Save changes')).click();
  await shown('Saved.');

  // A fresh page reads the encrypted vault again.
  await driver.get(extensionUrl);
  await openTab('Personal data');
  await driver.wait(
    async () => (await labelled('First name').getAttribute('value')) === 'Fulana',
    15_000,
    'first name not saved',
  );
  assert.equal(await labelled('E-mail').getAttribute('value'), USERNAME);
  assert.equal(await labelled('Phone').getAttribute('value'), '+55 11 90000-0000');
  const data = await send('GET_PERSONAL_DATA');
  assert.equal(data.firstName, 'Fulana');
});

test('a login typed into a page is offered by the popup, saved and listed on the Dashboard', async () => {
  await driver.get(`${server.url}login`);
  // The content script reports its listeners once the page has loaded.
  await driver.sleep(700);
  await type('[name=email]', USERNAME);
  await type('[name=password]', PASSWORD);
  await (await button('Sign in')).click();
  await driver.sleep(500);

  await openPopupOnceReported();
  // textContent, not innerText: the stylesheet upper-cases the headings.
  await waitInPopup("return doc.body.textContent.includes('Save this login?')");
  await waitInPopup(`return doc.body.textContent.includes(${JSON.stringify(USERNAME)})`);
  await clickPopupButton('Save');
  await waitInPopup("return doc.body.textContent.includes('Login saved.')");
  await closePopup();

  await driver.get(extensionUrl);
  const saved = await send('GET_CREDENTIAL', { origin });
  assert.deepEqual(
    saved.map(({ kind, username, password }) => ({ kind, username, password })),
    [{ kind: 'password', username: USERNAME, password: PASSWORD }],
  );
  assert.equal(await send('GET_PENDING_CREDENTIAL', { origin }), null);

  await shown('Saved logins');
  await shown(USERNAME);
});

test('a backup file holds no plain data and imports into another vault', async () => {
  await other.driver.get(other.extensionUrl);
  await send(
    'SAVE_CREDENTIAL',
    {
      origin: OTHER_ORIGIN,
      credential: { kind: 'password', username: OTHER_USERNAME, password: OTHER_PASSWORD },
    },
    other.driver,
  );
  await send('SET_PERSONAL_DATA', { firstName: 'Beltrano' }, other.driver);

  await other.driver.get(other.extensionUrl);
  await openTab('Backup', other.driver);
  await type('[placeholder="Choose a backup passphrase"]', FILE_PASSPHRASE, other.driver);
  await (await button('Download backup', other.driver)).click();
  await shown('Backup downloaded.', other.driver);
  let files = [];
  await driver.wait(
    async () => {
      files = (await readdir(downloads)).filter((name) => name.endsWith('.json'));
      return files.length === 1;
    },
    15_000,
    'the backup was not downloaded',
  );
  const file = path.join(downloads, files[0]);
  const text = await readFile(file, 'utf-8');
  for (const plain of [OTHER_USERNAME, OTHER_PASSWORD, OTHER_ORIGIN, 'Beltrano', FILE_PASSPHRASE]) {
    assert.ok(!text.includes(plain), `the backup file holds ${plain} in plain text`);
  }

  await driver.get(extensionUrl);
  await openTab('Backup');
  await input('[aria-label="Backup file to import"]').sendKeys(file);
  await type('[placeholder="Passphrase of that backup"]', FILE_PASSPHRASE);
  await (await button('Preview import')).click();
  await shown('Add:');
  await (await button('Import')).click();
  await shown('Backup imported.');

  const logins = await send('GET_SAVED_LOGINS');
  assert.ok(
    logins.some((login) => login.origin === OTHER_ORIGIN && login.username === OTHER_USERNAME),
  );
  assert.ok(logins.some((login) => login.origin === origin && login.username === USERNAME));
  const [{ password }] = await send('GET_CREDENTIAL', { origin: OTHER_ORIGIN });
  assert.equal(password, OTHER_PASSWORD);
  assert.equal((await send('GET_PERSONAL_DATA')).firstName, 'Fulana');
});

test('the vault locks by itself after the time chosen in Settings', async () => {
  await driver.get(extensionUrl);
  await openTab('Settings');
  await shown('Auto-lock after');
  // Never is the setting until now, however long the browser has been idle.
  assert.equal((await send('VAULT_STATUS')).locked, false);
  const select = new Select(await input('#auto-lock-select'));
  await select.selectByVisibleText('30 seconds');
  await shown('Auto-lock updated.');
  assert.equal((await send('GET_APP_SETTINGS')).autoLockSeconds, 30);

  // Nothing touches the keyboard or the mouse of the browser meanwhile.
  await driver.wait(
    async () => (await send('VAULT_STATUS')).locked,
    90_000,
    'the vault never locked',
    2000,
  );

  await driver.get(extensionUrl);
  await openTab('Personal data');
  await shown('Vault is locked');
  await send('VAULT_UNLOCK', { unlockMethod: 'passphrase', passphrase: PASSPHRASE });
  assert.equal((await send('GET_PERSONAL_DATA')).firstName, 'Fulana');
});
