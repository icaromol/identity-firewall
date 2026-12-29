// The password generator and the save notice (ADR-037) in a real Firefox: the
// content script, its closed shadow roots and trusted clicks. Run with
// `pnpm test:firefox`.

import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  buttonBox,
  itemBox,
  menuOrigin,
  noticeBox,
  noticeButtonBox,
} from '../../content/inPageLayout.ts';
import {
  clickAt,
  driver,
  extensionUrl,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
} from './harness.mjs';

const SIGNUP = `<!doctype html><body style="margin:0;padding:220px 80px">
<style>input{display:block;width:260px;height:28px;margin-bottom:24px}</style>
<form method="post" action="/done">
<input type="email" name="email"><input type="password" name="password">
<input type="password" name="confirm"></form>`;

let browser;
let site;
let origin;

before(async () => {
  site = await startSite({ '/done': '<!doctype html><p>done</p>' }, SIGNUP);
  origin = new URL(site.url).origin;
  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);
});

after(async () => {
  await browser?.close();
  site?.close();
});

async function openSignup() {
  await driver.get(site.url);
  await driver.wait(
    () => driver.executeScript("return !!document.querySelector(':root > div')"),
    15_000,
  );
  await driver.sleep(700);
}

const value = (name) =>
  driver.executeScript('return document.getElementsByName(arguments[0])[0].value', name);

async function submit(email, password) {
  await driver.executeScript(
    `const [email, password] = arguments;
    document.forms[0].email.value = email;
    document.forms[0].password.value = password;
    document.forms[0].requestSubmit();`,
    email,
    password,
  );
  await driver.wait(async () => (await driver.getCurrentUrl()).endsWith('/done'), 15_000);
  // The notice is the only thing the extension draws on this page.
  await driver.wait(
    () => driver.executeScript("return !!document.querySelector(':root > div')"),
    15_000,
  );
}

async function fromExtension(type, payload) {
  await driver.get(extensionUrl);
  return send(type, payload);
}

const width = () => driver.executeScript('return document.documentElement.clientWidth');

beforeEach(openSignup);

test('a generated password fills the password and its confirmation', async () => {
  const field = await driver.executeScript(
    `const { left, top, width, height } = document.getElementsByName('password')[0].getBoundingClientRect();
    return { left, top, width, height };`,
  );
  const button = buttonBox(field, await width());
  await clickAt(button);
  await driver.sleep(700);
  await clickAt(itemBox(menuOrigin(button, await width()), 0));

  await driver.wait(async () => (await value('password')) !== '', 15_000);
  assert.equal((await value('password')).length, 20);
  assert.equal(await value('confirm'), await value('password'));
});

test('Discard on the next page saves nothing', async () => {
  await submit('discard@example.com', 'not-accepted');
  await driver.sleep(700);
  await clickAt(noticeButtonBox(noticeBox(await width()), 1));
  await driver.sleep(1000);

  assert.equal(await fromExtension('GET_PENDING_CREDENTIAL', { origin }), null);
  assert.deepEqual(await send('GET_CREDENTIAL', { origin }), []);
});

test('the notice saves by itself after a few seconds on the next page', async () => {
  await submit('ana@example.com', 'accepted-password');
  await driver.sleep(12_000);

  assert.deepEqual(await fromExtension('GET_CREDENTIAL', { origin }), [
    { kind: 'password', username: 'ana@example.com', password: 'accepted-password' },
  ]);
});
