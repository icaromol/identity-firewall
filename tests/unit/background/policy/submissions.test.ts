import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  flushPendingSubmissions,
  handleFieldsSubmitted,
  handleGetSubmissionHistory,
} from '../../../../background/policy/submissions';
import { setAppSettings } from '../../../../background/settings/storage';
import { generateAesGcmKeyFromBits } from '../../../../background/vault/crypto';
import {
  clearCachedUnlockKey,
  initializeVaultIndex,
  setCachedUnlockKey,
} from '../../../../background/vault/storage';
import { bytesToBase64 } from '../../../../shared/bytes';
import { FieldsSubmittedMessageSchema } from '../../../../shared/messages';
import { VaultIndexSchema } from '../../../../shared/vault-schema';

const ORIGIN = 'https://example.com';
const bits = new Uint8Array(32).fill(7);

const submit = (filledByExtension: boolean, origin = ORIGIN) =>
  handleFieldsSubmitted({
    type: 'FIELDS_SUBMITTED',
    payload: { origin, fields: [{ label: 'Name', filledByExtension }] },
  });

const history = () =>
  handleGetSubmissionHistory({ type: 'GET_SUBMISSION_HISTORY', payload: { origin: ORIGIN } });

beforeEach(async () => {
  fakeBrowser.reset();
  await initializeVaultIndex(
    // Written without submissionHistory, like a vault from before the field.
    VaultIndexSchema.parse({
      schemaVersion: 1,
      rootIdentity: { rootSecretB64: bytesToBase64(bits), createdAt: 1 },
      serviceIdentities: {},
      aliasProviderConfig: { provider: 'none' },
      policies: [],
      privacyLedger: [],
      highTrustOrigins: [],
    }),
    await generateAesGcmKeyFromBits(bits),
    { passphrase: { kdfParams: { t: 1, m: 8, p: 1 }, ivB64: '', ciphertextB64: '' }, passkeys: [] },
  );
  await setCachedUnlockKey(bits);
});

describe('submission history', () => {
  it('records only sites the extension has filled, typed forms included afterwards', async () => {
    expect(await submit(false)).toEqual({ recorded: false });
    expect(await submit(true)).toEqual({ recorded: true });
    expect(await submit(false)).toEqual({ recorded: true });

    expect(await history()).toMatchObject([
      { origin: ORIGIN, at: expect.any(Number), fields: [{ label: 'Name' }] },
      { fields: [{ filledByExtension: false }] },
    ]);
  });

  it('records nothing when the setting is off', async () => {
    await setAppSettings({ recordSubmissions: false });
    await submit(true);
    expect(await history()).toEqual([]);
  });

  it('holds a submission while locked and writes it on the next flush', async () => {
    await clearCachedUnlockKey();
    expect(await submit(true)).toEqual({ recorded: false });

    await setCachedUnlockKey(bits);
    await flushPendingSubmissions();
    await flushPendingSubmissions();
    expect(await history()).toHaveLength(1);
  });
});

describe('FIELDS_SUBMITTED labels', () => {
  it('are cleaned again by the background, whatever the sender did', () => {
    const { payload } = FieldsSubmittedMessageSchema.parse({
      type: 'FIELDS_SUBMITTED',
      payload: {
        origin: 'https://example.com',
        fields: [{ label: 'Sent to a@example.com, +55 11 98765-4321', filledByExtension: false }],
      },
    });
    expect(payload.fields[0]?.label).toBe('Sent to …, …');
  });
});
