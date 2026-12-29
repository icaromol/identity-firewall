// Identities in a real Firefox (ADR-035): a German identity set as the default
// fills a signup form from the popup, and with "Always ask" the popup asks
// which identity. Run with `pnpm test:firefox`.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import {
  closePopup,
  driver,
  extensionUrl,
  fieldValues,
  inPopup,
  openPopupOnceReported,
  send,
  setUpVault,
  startBrowser,
  startSite,
  useBrowser,
  waitInPopup,
} from './harness.mjs';

let browser;
let servers;
let first;
let second;

// The popup's main button, named after the number of fields it fills.
const clickFill = () =>
  inPopup(
    `[...doc.querySelectorAll('button')].find((button) => /^Fill (\\d+ fields?|nothing)$/.test(button.textContent.trim())).click();`,
  );

const identitySelect = (action) =>
  inPopup(
    `const select = doc.querySelector('select[aria-label="Identity"]');
    ${action}`,
  );

async function openPopupOn(site) {
  await closePopup();
  await driver.get(site);
  await openPopupOnceReported();
  await waitInPopup("return doc.body.innerText.includes('fields found')");
}

async function createPersona(name, country) {
  const { personas } = await send('CREATE_PERSONA', { name, country });
  return personas.find((persona) => persona.name === name);
}

before(async () => {
  const html = await readFile(path.join(import.meta.dirname, 'signup.html'), 'utf-8');
  servers = [await startSite({}, html), await startSite({}, html)];
  [first, second] = servers.map((server) => server.url);

  browser = await startBrowser();
  useBrowser(browser);
  await setUpVault(browser);
  await send('SET_DEFAULT_BEHAVIOUR', { defaultBehaviour: 'persona' });
});

after(async () => {
  await browser?.close();
  for (const server of servers ?? []) server.close();
});

test('a German identity set as the default fills the form and shows in the Dashboard', async () => {
  const shopping = await createPersona('Shopping', 'DE');
  assert.equal(shopping.country, 'DE');
  await send('SET_DEFAULT_PERSONA', { id: shopping.id });

  await driver.get(extensionUrl);
  await driver.executeScript(
    `[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Identities').click();`,
  );
  await driver.wait(
    () =>
      driver.executeScript(
        `const card = document.querySelector('[data-testid="identity"][data-name="Shopping"]');
        return !!card && card.innerText.includes('Germany') && card.innerText.includes(arguments[0]);`,
        shopping.values.firstName,
      ),
    15_000,
  );

  await openPopupOn(first);
  await waitInPopup(
    `return [...doc.querySelectorAll('[data-testid="request-field"] select')].every((select) => select.value === 'persona')`,
  );
  await waitInPopup(
    `return doc.querySelector('select[aria-label="Identity"]')?.selectedOptions[0].textContent.trim() === 'Shopping'`,
  );
  await clickFill();
  await waitInPopup("return doc.body.innerText.includes('Applied.')");

  const values = await fieldValues();
  assert.equal(values['first-name'], shopping.values.firstName);
  assert.equal(values.email, shopping.values.email);
  assert.equal(values['company-name'], shopping.values.company);
  assert.match(values.email, /@example\.com$/);
});

test('with Always ask the popup asks which identity and fills from the one chosen', async () => {
  await closePopup();
  await driver.get(extensionUrl);
  await send('SET_DEFAULT_PERSONA', { id: null });
  const travel = await createPersona('Travel', 'GB');

  await openPopupOn(second);
  await waitInPopup(
    `return [...doc.querySelectorAll('[data-testid="request-field"] select')].every((select) => select.value === 'persona')`,
  );
  await waitInPopup(`return doc.querySelector('select[aria-label="Identity"]')?.value === ''`);
  assert.deepEqual(await fieldValues(), {
    'first-name': '',
    'company-name': '',
    email: '',
    country: 'Brazil',
  });

  await identitySelect(
    `select.value = ${JSON.stringify(travel.id)};
    select.dispatchEvent(new content.Event('change', { bubbles: true }));`,
  );
  await waitInPopup(
    `return doc.querySelector('select[aria-label="Identity"]')?.selectedOptions[0].textContent.trim() === 'Travel'`,
  );
  await clickFill();
  await waitInPopup("return doc.body.innerText.includes('Applied.')");

  const values = await fieldValues();
  assert.equal(values['first-name'], travel.values.firstName);
  assert.equal(values.email, travel.values.email);
});
