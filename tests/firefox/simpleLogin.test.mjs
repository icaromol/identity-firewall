// SimpleLogin in a real Firefox, with SimpleLogin faked at the network: connect,
// fill an alias into a signup form, disable it, disconnect. Run with
// `pnpm test:firefox`.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { KEY, SIMPLELOGIN_ALIAS } from './fakeSimpleLogin.mjs';
import {
  addonId,
  addy,
  closePopup,
  driver,
  extensionUrl,
  fieldValues,
  inBrowser,
  inPopup,
  openPopupOnceReported,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
  waitInPopup,
} from './harness.mjs';

const REAL_EMAIL = 'fulana@example.com';
const ORIGINS = ['https://app.simplelogin.io/*'];
const DATA_COLLECTION = ['authenticationInfo', 'browsingActivity'];

let browser;
let server;
let site;
let origin;

before(async () => {
  const html = await readFile(path.join(import.meta.dirname, 'signup.html'), 'utf-8');
  server = await startSite({}, html);
  site = server.url;
  origin = new URL(site).origin;

  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);
  await send('SET_PERSONAL_DATA', { email: REAL_EMAIL });
  await send('SET_POLICY', { scope: { kind: 'global' }, fieldType: 'email', action: 'alias' });
});

after(async () => {
  await browser?.close();
  server?.close();
});

// The permission prompt cannot be answered by automation: changed directly.
const changePermission = (method) =>
  inBrowser(
    `const [id, method, origins, dataCollection, done] = arguments;
    const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    ExtensionPermissions[method](id, { permissions: [], origins, data_collection: dataCollection }, WebExtensionPolicy.getByID(id).extension).then(() => done());`,
    addonId,
    method,
    ORIGINS,
    DATA_COLLECTION,
  );

const grantedOrigins = () =>
  inBrowser(
    `const [id, done] = arguments;
    const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs');
    ExtensionPermissions.get(id).then((granted) => done(granted.origins));`,
    addonId,
  );

async function fillWithAlias() {
  await closePopup();
  await driver.get(site);
  await openPopupOnceReported();
  await waitInPopup("return doc.body.innerText.includes('fields found')");
  await inPopup(
    `const select = [...doc.querySelectorAll('li')].find((li) => li.textContent.includes('E-mail')).querySelector('select');
    select.value = 'alias';
    select.dispatchEvent(new content.Event('change', { bubbles: true }));
    [...doc.querySelectorAll('button')].find((button) => /^Fill (\\d+ fields?|nothing)$/.test(button.textContent.trim())).click();`,
  );
}

test('nothing is asked of SimpleLogin before it is connected', async () => {
  await driver.get(extensionUrl);
  assert.deepEqual(await send('ALIAS_STATUS'), {
    connected: false,
    provider: null,
    plan: null,
    domain: null,
  });
  assert.deepEqual(addy.simpleLogin.calls, []);
  assert.ok(!(await grantedOrigins()).includes(ORIGINS[0]));
});

test('connecting SimpleLogin checks the key and keeps no other service connected', async () => {
  await changePermission('add');
  await driver.get(extensionUrl);

  const status = await send('ALIAS_CONNECT', { provider: 'simplelogin', apiKey: KEY });
  assert.equal(status.connected, true);
  assert.equal(status.provider, 'simplelogin');
  assert.equal(status.plan, 'free');
  assert.deepEqual(addy.simpleLogin.calls, ['GET /user_info']);
  assert.deepEqual(addy.calls, []);
});

test('Submit creates one SimpleLogin alias and fills it into the e-mail field', async () => {
  await fillWithAlias();
  await waitInPopup("return doc.body.innerText.includes('Applied.')");

  const values = await fieldValues();
  assert.equal(values.email, SIMPLELOGIN_ALIAS);
  assert.notEqual(values.email, REAL_EMAIL);
  const creates = addy.simpleLogin.calls.filter((call) => call === 'POST /alias/random/new');
  assert.equal(creates.length, 1);
  assert.deepEqual(addy.calls, []);

  await driver.get(extensionUrl);
  assert.deepEqual(await send('GET_ALIASES'), [
    { origin, email: SIMPLELOGIN_ALIAS, active: true, provider: 'simplelogin' },
  ]);
});

test('disabling the alias turns it off at SimpleLogin and the e-mail stays empty', async () => {
  await driver.get(extensionUrl);
  addy.simpleLogin.calls.length = 0;
  await send('DISABLE_ALIAS', { origin });
  assert.deepEqual(addy.simpleLogin.calls, ['GET /aliases/7', 'POST /aliases/7/toggle']);
  assert.deepEqual(await send('GET_ALIASES'), [
    { origin, email: SIMPLELOGIN_ALIAS, active: false, provider: 'simplelogin' },
  ]);

  await fillWithAlias();
  await waitInPopup(`const box = doc.querySelector('[role="alert"]');
    return !!box && box.innerText.includes('is disabled');`);
  assert.equal((await fieldValues()).email, '');
});

test('disconnecting forgets the key and removes access to SimpleLogin', async () => {
  await closePopup();
  await driver.get(extensionUrl);
  addy.simpleLogin.calls.length = 0;
  const status = await send('ALIAS_DISCONNECT');
  assert.equal(status.connected, false);
  assert.equal((await send('ALIAS_STATUS')).connected, false);
  assert.ok(!(await grantedOrigins()).includes(ORIGINS[0]));

  await fillWithAlias();
  await waitInPopup(`const box = doc.querySelector('[role="alert"]');
    return !!box && box.innerText.includes('e-mail field was not filled');`);
  assert.equal((await fieldValues()).email, '');
  assert.deepEqual(addy.simpleLogin.calls, []);
});
