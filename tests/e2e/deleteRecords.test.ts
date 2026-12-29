// Deleting from the Dashboard, checked against the encrypted storage itself:
// the blobs are read from storage.local and decrypted here, not asked of the
// background.

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/extension';
import { type FixtureServer, startFixtureServer } from './fixtures/server';

type ChromeApi = {
  chrome: {
    runtime: { sendMessage: (m: unknown) => Promise<{ ok: boolean; data?: unknown }> };
    storage: Record<'local' | 'session', { get: (k: null) => Promise<Record<string, unknown>> }>;
  };
};

const PASSPHRASE = 'correct horse battery staple';
const OTHER = 'https://other.example';

let site: FixtureServer;
test.beforeAll(async () => {
  site = await startFixtureServer('submission.html');
});
test.afterAll(async () => {
  await site.close();
});

async function send(page: Page, type: string, payload: unknown = {}): Promise<unknown> {
  const response = await page.evaluate(
    (message) => (globalThis as unknown as ChromeApi).chrome.runtime.sendMessage(message),
    { type, payload },
  );
  expect(response, type).toMatchObject({ ok: true });
  return response.data;
}

interface Vault {
  records: { ledger: string[]; history: string[] };
  rules: unknown;
  logins: string[];
  raw: string;
}

// Decrypts the index and every site payload straight from storage.local.
function readStorage(page: Page): Promise<Vault> {
  return page.evaluate(async () => {
    const { storage } = (globalThis as unknown as ChromeApi).chrome;
    const local = await storage.local.get(null);
    const session = await storage.session.get(null);
    const bytes = (b64: unknown) => Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
    const aes = (raw: BufferSource) =>
      crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const open = async (name: string, key: CryptoKey) => {
      const blob = local[name] as { ivB64: string; ciphertextB64: string };
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes(blob.ivB64) },
        key,
        bytes(blob.ciphertextB64),
      );
      return JSON.parse(new TextDecoder().decode(plain));
    };

    const index = await open('if_vault_index_v1', await aes(bytes(session.if_vault_data_key_v2)));
    const root = await crypto.subtle.importKey(
      'raw',
      bytes(index.rootIdentity.rootSecretB64),
      'HKDF',
      false,
      ['deriveBits'],
    );
    const logins: string[] = [];
    for (const [origin, meta] of Object.entries(
      index.serviceIdentities as Record<string, { payloadStorageKey: string }>,
    )) {
      const info = new TextEncoder().encode(`identity-firewall:site-payload:v1:${origin}`);
      const bits = await crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: bytes(local.if_vault_salt_v1), info },
        root,
        256,
      );
      const payload = await open(`if_vault_site_${meta.payloadStorageKey}_v1`, await aes(bits));
      for (const credential of payload.credentials) logins.push(credential.username);
    }
    const origins = (entries: { origin: string }[]) =>
      [...new Set(entries.map((e) => e.origin))].sort();
    return {
      records: {
        ledger: origins(index.privacyLedger),
        history: origins(index.submissionHistory),
      },
      rules: [index.policies, index.highTrustOrigins],
      logins: logins.sort(),
      raw: JSON.stringify(local),
    };
  });
}

// Sends from the extension's content script on `page`: its isolated world.
async function sendFromContentScript(page: Page, messages: unknown[]): Promise<unknown[]> {
  const cdp = await page.context().newCDPSession(page);
  const worlds: number[] = [];
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.auxData?.type === 'isolated') worlds.push(context.id);
  });
  await cdp.send('Runtime.enable');
  for (const contextId of worlds) {
    const { result } = await cdp.send('Runtime.evaluate', {
      contextId,
      awaitPromise: true,
      returnByValue: true,
      expression: `globalThis.chrome?.runtime?.id
        ? Promise.all(${JSON.stringify(messages)}.map((m) => chrome.runtime.sendMessage(m)))
        : null`,
    });
    if (result.value) return result.value as unknown[];
  }
  throw new Error('content script world not found');
}

test('deletes a login, one site and everything from the encrypted vault', async ({
  context,
  extensionId,
}) => {
  const setup = await context.newPage();
  await setup.goto(`chrome-extension://${extensionId}/popup.html`);
  await setup.getByPlaceholder('Choose a passphrase').fill(PASSPHRASE);
  await setup.getByPlaceholder('Repeat the passphrase').fill(PASSPHRASE);
  await setup.getByRole('button', { name: 'Set up with Passphrase' }).click();
  await expect(setup.getByRole('button', { name: 'Lock vault' })).toBeVisible();
  await send(setup, 'SET_APP_SETTINGS', { autoLockSeconds: null, logLevel: 'off' });
  await send(setup, 'SET_POLICY', {
    scope: { kind: 'global' },
    fieldType: 'email',
    action: 'synthetic',
  });
  for (const fieldType of ['firstName', 'lastName']) {
    await send(setup, 'SET_POLICY', { scope: { kind: 'global' }, fieldType, action: 'deny' });
  }
  await send(setup, 'SET_POLICY', {
    scope: { kind: 'global' },
    fieldType: 'phone',
    action: 'synthetic',
  });

  const filled = await context.newPage();
  await filled.goto(site.origin);
  await expect(filled.locator('[name=email]')).not.toHaveValue('');
  await filled.getByRole('button', { name: 'Send' }).click();
  await send(setup, 'FIELDS_SUBMITTED', {
    origin: OTHER,
    fields: [{ label: 'Mail', filledByExtension: false, dataType: 'email' }],
  });
  for (const [origin, username] of [
    [site.origin, 'first-user'],
    [OTHER, 'second-user'],
  ]) {
    await send(setup, 'SAVE_CREDENTIAL', {
      origin,
      credential: { kind: 'password', username, password: 'hunter2' },
    });
  }
  const both = [site.origin, OTHER].sort();
  await expect.poll(async () => (await readStorage(setup)).records.history).toEqual(both);
  const initial = await readStorage(setup);
  expect(initial.records.ledger).toEqual([site.origin]);
  expect(initial.logins).toEqual(['first-user', 'second-user']);

  // A content script is refused, and nothing changes.
  const refused = await sendFromContentScript(filled, [
    { type: 'DELETE_SITE_RECORDS', payload: { origin: site.origin } },
    { type: 'DELETE_ALL_RECORDS' },
    {
      type: 'DELETE_CREDENTIAL',
      payload: { origin: site.origin, kind: 'password', username: 'first-user' },
    },
    { type: 'GET_SAVED_LOGINS' },
  ]);
  expect(refused).toEqual(Array(4).fill({ ok: false, error: 'NOT_ALLOWED' }));
  expect((await readStorage(setup)).raw).toBe(initial.raw);

  await send(setup, 'CREATE_PERSONA', { name: 'Shopping', country: 'DE' });
  const withPersona = await readStorage(setup);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  // Typed and not saved: deleting records leaves it in the form.
  await options.getByRole('button', { name: 'Personal data' }).click();
  await options.getByRole('textbox', { name: 'First name' }).fill('Unsaved');
  await options.getByRole('button', { name: 'Who knows what' }).click();
  const cards = options.getByTestId('exposure-site');
  const logins = options.getByTestId('saved-login');
  await expect(cards).toHaveCount(2);
  await expect(logins).toHaveCount(2);
  const siteCard = cards.filter({ hasText: site.origin });
  for (const summary of await options.getByText('Details').all()) await summary.click();
  const siteLogin = logins.filter({ hasText: 'first-user' });
  const buttons = [
    siteCard.getByRole('button', { name: 'Delete records' }),
    options.getByRole('button', { name: 'Delete all records' }),
    siteLogin.getByRole('button', { name: 'Delete login' }),
  ];

  // Cancelling leaves the storage byte for byte as it was.
  const questions: string[] = [];
  for (const button of buttons) {
    options.once('dialog', (dialog) => {
      questions.push(dialog.message());
      return dialog.dismiss();
    });
    await button.click();
  }
  expect(questions).toHaveLength(3);
  expect(questions[0]).toContain(`Delete all records of ${site.origin}?`);
  expect(questions[0]).toContain(
    'rules, Safe Mode choices, saved logins and e-mail aliases are kept',
  );
  for (const question of questions) {
    expect(question).toContain('the site keeps whatever it has already received');
  }
  expect(questions[0]).not.toContain('identity');
  expect(questions[1]).toContain('Every identity is deleted too.');
  expect((await readStorage(setup)).raw).toBe(withPersona.raw);

  options.on('dialog', (dialog) => dialog.accept());

  await siteLogin.getByRole('button', { name: 'Delete login' }).click();
  await expect(logins).toHaveCount(1);
  let now = await readStorage(setup);
  expect(now.logins).toEqual(['second-user']);
  expect(now.records).toEqual(initial.records);

  await siteCard.getByRole('button', { name: 'Delete records' }).click();
  await expect(cards).toHaveCount(1);
  now = await readStorage(setup);
  expect(now.records).toEqual({ ledger: [], history: [OTHER] });
  expect(now.logins).toEqual(['second-user']);
  expect(now.rules).toEqual(initial.rules);

  await options.getByRole('button', { name: 'Delete all records' }).click();
  await expect(cards).toHaveCount(0);
  now = await readStorage(setup);
  expect(now.records).toEqual({ ledger: [], history: [] });
  expect(now.logins).toEqual(['second-user']);
  expect(now.rules).toEqual(initial.rules);

  await options.getByRole('button', { name: 'Identities' }).click();
  await expect(options.getByText('No identities yet.')).toBeVisible();
  await expect(options.getByTestId('identity')).toHaveCount(0);
  await options.getByRole('button', { name: 'Personal data' }).click();
  await expect(options.getByRole('textbox', { name: 'First name' })).toHaveValue('Unsaved');
});
