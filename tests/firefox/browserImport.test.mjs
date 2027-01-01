// Importing a Firefox password export from the Dashboard, in a real Firefox,
// with synthetic data only. Run with `pnpm test:firefox`.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { By } from 'selenium-webdriver';
import {
  clickPopupButton,
  closePopup,
  driver,
  extensionUrl,
  fieldValues,
  openPopupOnceReported,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
  waitInPopup,
} from './harness.mjs';

const LOGIN_PAGE = `<!doctype html><body>
<form onsubmit="return false">
<input type="email" name="email">
<input type="password" name="password">
<button type="submit">Sign in</button></form>`;
const USERNAME = 'fulana@example.com';
const PASSWORD = 'synthetic-pass-4711';
const OTHER_ORIGIN = 'https://fox.example';
const OTHER_USERNAME = 'zed';

let browser;
let server;
let origin;
let file;

before(async () => {
  server = await startSite({}, LOGIN_PAGE);
  origin = new URL(server.url).origin;
  const lines = [
    '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"',
    `"${origin}","${USERNAME}","${PASSWORD}","","${origin}","{1}","1","2","1700000000000"`,
    `"${OTHER_ORIGIN}","${OTHER_USERNAME}","fox-password","","${OTHER_ORIGIN}","{2}","1","2","1700000000000"`,
  ];
  file = path.join(await mkdtemp(path.join(tmpdir(), 'formmask-csv-')), 'logins.csv');
  await writeFile(file, lines.join('\n'));

  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);
});

after(async () => {
  await browser?.close();
  server?.close();
});

// textContent, not innerText: some labels are upper-cased by the stylesheet.
async function shown(text) {
  try {
    await driver.wait(
      () => driver.executeScript('return document.body.textContent.includes(arguments[0])', text),
      15_000,
    );
  } catch (error) {
    const page = await driver.executeScript('return document.body.textContent');
    throw new Error(`"${text}" never shown: ${page.replace(/\s+/g, ' ')}`, { cause: error });
  }
}

const button = (label) =>
  driver.wait(
    async () => (await driver.findElements(By.xpath(`//button[normalize-space()="${label}"]`)))[0],
    15_000,
    `no "${label}" button`,
  );

const click = async (label) => (await button(label)).click();

test('a Firefox password file is imported from the Dashboard and listed', async () => {
  await driver.get(extensionUrl);
  await click('Backup');
  await shown('Import passwords from a browser');

  await driver.findElement(By.css('[aria-label="Password file from a browser"]')).sendKeys(file);
  await shown('2 new, 0 different, 0 already saved, 0 skipped.');
  await shown(`New: ${OTHER_ORIGIN} · ${OTHER_USERNAME}`);
  const preview = await driver.findElement(By.css('[data-testid="browser-import-preview"]'));
  assert.ok(!(await preview.getText()).includes(PASSWORD));
  await (await preview.findElement(By.xpath('.//button[normalize-space()="Import"]'))).click();

  await shown('Passwords imported.');
  await shown('2 logins added.');
  await shown('Undo last merge');

  const logins = await send('GET_SAVED_LOGINS');
  assert.ok(logins.some((login) => login.origin === origin && login.username === USERNAME));
  assert.ok(
    logins.some((login) => login.origin === OTHER_ORIGIN && login.username === OTHER_USERNAME),
  );

  await click('Who knows what');
  await shown(OTHER_ORIGIN);
  await shown(origin);
});

test('an imported login is filled on a local login page', async () => {
  await driver.get(`${server.url}login`);
  await openPopupOnceReported();
  await waitInPopup("return doc.body.textContent.includes('Saved logins')");
  await clickPopupButton('Fill');
  await waitInPopup("return doc.body.textContent.includes('Filled.')");
  await closePopup();

  const values = await fieldValues();
  assert.equal(values.email, USERNAME);
  assert.equal(values.password, PASSWORD);
});

test('Undo removes the imported logins', async () => {
  await driver.get(extensionUrl);
  await click('Backup');
  await click('Undo last merge');
  await driver.wait(
    async () => {
      try {
        await driver.switchTo().alert().accept();
        return true;
      } catch {
        return false;
      }
    },
    15_000,
    'the Undo question never appeared',
  );
  await shown('Last merge undone.');

  assert.deepEqual(await send('GET_SAVED_LOGINS'), []);
  assert.deepEqual(await send('GET_CREDENTIAL', { origin }), []);
});
