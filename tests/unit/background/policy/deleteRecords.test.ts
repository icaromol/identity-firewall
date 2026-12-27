import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { recordDisclosure } from '../../../../background/policy/ledger';
import { setHighTrustOrigin, setPolicy } from '../../../../background/policy/storage';
import { handleFieldsSubmitted } from '../../../../background/policy/submissions';
import { handleRuntimeMessage } from '../../../../background/router/dispatch';
import { setAppSettings } from '../../../../background/settings/storage';
import { saveCredential } from '../../../../background/vault/credentials/storage';
import { createRootIdentity } from '../../../../background/vault/setup';
import { clearCachedUnlockKey, readVaultIndex } from '../../../../background/vault/storage';
import type { MessageResponse } from '../../../../shared/messages';
import { normalizeOrigin } from '../../../../shared/origin';

const EXTENSION = 'chrome-extension://self/';
const PAGE = { url: `${EXTENSION}options.html` };
const CONTENT_SCRIPT = { url: 'https://a.example/form', tab: { id: 1 } };
const A = 'https://a.example';
const B = 'https://b.example';

function send(message: unknown, sender: object = PAGE): Promise<MessageResponse> {
  return new Promise((resolve) => {
    handleRuntimeMessage(message, sender as never, resolve);
  });
}

const submit = (origin: string, label = 'Mail') =>
  handleFieldsSubmitted({
    type: 'FIELDS_SUBMITTED',
    payload: { origin, fields: [{ label, filledByExtension: false, dataType: 'email' }] },
  });

// readVaultIndex decrypts what storage.local holds: nothing is cached.
async function stored() {
  const index = await readVaultIndex();
  return {
    ledger: index.privacyLedger.map((e) => e.origin),
    history: index.submissionHistory.map((e) => e.origin),
    policies: index.policies,
    highTrust: index.highTrustOrigins,
  };
}

const logins = async () => (await send({ type: 'GET_SAVED_LOGINS' })) as { data: unknown };
const storage = async () => JSON.stringify(await fakeBrowser.storage.local.get(null));

const deletions = [
  { type: 'DELETE_SITE_RECORDS', payload: { origin: A } },
  { type: 'DELETE_ALL_RECORDS' },
  { type: 'DELETE_CREDENTIAL', payload: { origin: A, kind: 'password', username: `user@${A}` } },
];

beforeEach(async () => {
  fakeBrowser.reset();
  vi.spyOn(fakeBrowser.runtime, 'getURL').mockReturnValue(EXTENSION);
  await setAppSettings({ consentAccepted: true });
  await createRootIdentity('correct horse battery staple');
  for (const origin of [A, B]) {
    await recordDisclosure(origin, ['email'], { email: 'synthetic' }, []);
    await submit(origin);
    await saveCredential(normalizeOrigin(origin), {
      kind: 'password',
      username: `user@${origin}`,
      password: 'hunter2',
    });
  }
  await setPolicy({ scope: { kind: 'origin', origin: A }, fieldType: 'email', action: 'deny' });
  await setHighTrustOrigin(A, true);
});

describe('deleting records and logins', () => {
  it('removes one site from the ledger and the history, and nothing else', async () => {
    const before = await stored();
    const savedBefore = await logins();

    expect(await send(deletions[0])).toMatchObject({ ok: true });

    expect(await stored()).toEqual({ ...before, ledger: [B], history: [B] });
    expect(await logins()).toEqual(savedBefore);
  });

  it('removes every record and keeps rules, Safe Mode and logins', async () => {
    const before = await stored();
    const savedBefore = await logins();

    expect(await send(deletions[1])).toMatchObject({ ok: true });

    expect(await stored()).toEqual({ ...before, ledger: [], history: [] });
    expect(await logins()).toEqual(savedBefore);
  });

  it('lists logins without passwords and removes only the chosen one', async () => {
    const before = await stored();
    expect((await logins()).data).toEqual([
      { origin: A, kind: 'password', username: `user@${A}` },
      { origin: B, kind: 'password', username: `user@${B}` },
    ]);

    expect(await send(deletions[2])).toMatchObject({ ok: true });

    expect((await logins()).data).toEqual([{ origin: B, kind: 'password', username: `user@${B}` }]);
    expect(await stored()).toEqual(before);
  });

  it.each([...deletions, { type: 'GET_SAVED_LOGINS' }])(
    'refuses $type from a content script',
    async (message) => {
      const before = await storage();

      expect(await send(message, CONTENT_SCRIPT)).toEqual({ ok: false, error: 'NOT_ALLOWED' });

      expect(await storage()).toBe(before);
    },
  );

  it.each(deletions)('refuses $type while the vault is locked', async (message) => {
    const before = await storage();
    await clearCachedUnlockKey();

    expect(await send(message)).toEqual({ ok: false, error: 'VAULT_LOCKED' });

    expect(await storage()).toBe(before);
  });

  it('keeps what another site sends while a delete is running', async () => {
    await Promise.all([
      submit(B, 'before'),
      send(deletions[0]),
      submit(B, 'after'),
      recordDisclosure(B, ['firstName'], {}, ['firstName']),
    ]);

    const { privacyLedger, submissionHistory } = await readVaultIndex();
    expect(submissionHistory.map((e) => [e.origin, e.fields[0]?.label])).toEqual([
      [B, 'Mail'],
      [B, 'before'],
      [B, 'after'],
    ]);
    expect(privacyLedger.map((e) => e.origin)).toEqual([B, B]);
  });

  it('drops submissions still waiting for an unlock', async () => {
    const pending = [A, B].map((origin) => ({ origin, at: 1, fields: [] }));
    await fakeBrowser.storage.session.set({ if_pending_submissions_v1: pending });

    await send(deletions[0]);

    expect(await fakeBrowser.storage.session.get('if_pending_submissions_v1')).toEqual({
      if_pending_submissions_v1: [pending[1]],
    });
  });
});
