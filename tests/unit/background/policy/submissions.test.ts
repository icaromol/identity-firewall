import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  flushPendingSubmissions,
  handleFieldsSubmitted,
  handleGetSubmissionHistory,
  removeSubmission,
} from '../../../../background/policy/submissions';
import { setAppSettings } from '../../../../background/settings/storage';
import { generateAesGcmKeyFromBits } from '../../../../background/vault/crypto';
import {
  clearCachedUnlockKey,
  initializeVaultIndex,
  setCachedUnlockKey,
  updateVaultIndex,
} from '../../../../background/vault/storage';
import { bytesToBase64 } from '../../../../shared/bytes';
import { FieldsSubmittedMessageSchema } from '../../../../shared/messages';
import { VaultIndexSchema } from '../../../../shared/vault-schema';

const ORIGIN = 'https://example.com';
const bits = new Uint8Array(32).fill(7);

const submit = (filledByExtension: boolean, dataType: 'firstName' | null = null) =>
  handleFieldsSubmitted({
    type: 'FIELDS_SUBMITTED',
    payload: { origin: ORIGIN, fields: [{ label: 'Name', filledByExtension, dataType }] },
  });

const history = () =>
  handleGetSubmissionHistory({ type: 'GET_SUBMISSION_HISTORY', payload: { origin: ORIGIN } });

beforeEach(async () => {
  fakeBrowser.reset();
  await setAppSettings({ consentAccepted: true });
  await initializeVaultIndex(
    // Written without submissionHistory, like a vault from before the field.
    VaultIndexSchema.parse({
      schemaVersion: 1,
      rootIdentity: { rootSecretB64: bytesToBase64(bits), createdAt: 1 },
      serviceIdentities: {},
      aliasProviderConfig: { provider: 'none' },
      policies: [],
      defaultBehaviour: 'aliasAndFake',
      privacyLedger: [],
      highTrustOrigins: [],
    }),
    await generateAesGcmKeyFromBits(bits),
    { passphrase: { kdfParams: { t: 1, m: 8, p: 1 }, ivB64: '', ciphertextB64: '' }, passkeys: [] },
  );
  await setCachedUnlockKey(bits);
});

describe('submission history', () => {
  it('keeps only personal-data fields until the extension has filled the site', async () => {
    const message = (label: string, dataType: 'email' | null) => ({
      label,
      filledByExtension: false,
      dataType,
    });
    await handleFieldsSubmitted({
      type: 'FIELDS_SUBMITTED',
      payload: { origin: ORIGIN, fields: [message('Search', null), message('Mail', 'email')] },
    });
    // A typed record does not make the site a filled one.
    expect(await submit(false)).toEqual({ recorded: false });

    expect((await history()).map((e) => e.fields)).toEqual([[message('Mail', 'email')]]);
  });

  it('records every field of a filled site, typed forms included afterwards', async () => {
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

describe('submission history over the per-site limit', () => {
  const entry = (
    at: number,
    filledByExtension: boolean,
    dataType: 'firstName' | 'email' | null,
  ) => ({
    origin: ORIGIN,
    at,
    fields: [{ label: 'Field', filledByExtension, dataType }],
  });
  const seed = (first: ReturnType<typeof entry>) =>
    updateVaultIndex((draft) => ({
      ...draft,
      submissionHistory: [
        first,
        ...Array.from({ length: 499 }, (_, i) => entry(i + 2, false, 'firstName')),
      ],
    }));

  it('keeps the only proof that the extension filled the site', async () => {
    await seed(entry(1, true, null));
    await submit(false, 'firstName');

    const kept = await history();
    expect(kept).toHaveLength(500);
    expect(kept[0]?.at).toBe(1);
    expect(kept[1]?.at).toBe(3);
    // Still a filled site: a field with no data type is recorded.
    expect(await submit(false)).toEqual({ recorded: true });
    expect((await history())[0]?.at).toBe(1);
  });

  it('keeps the only proof of a typed data type', async () => {
    await seed(entry(1, false, 'email'));
    await submit(false, 'firstName');

    const kept = await history();
    expect(kept).toHaveLength(500);
    expect(kept[0]).toEqual(entry(1, false, 'email'));
    expect(kept[1]?.at).toBe(3);
  });
});

describe('FIELDS_SUBMITTED labels', () => {
  it('are cleaned again by the background, whatever the sender did', () => {
    const { payload } = FieldsSubmittedMessageSchema.parse({
      type: 'FIELDS_SUBMITTED',
      payload: {
        origin: 'https://example.com',
        fields: [
          {
            label: 'Sent to a@example.com, +55 11 98765-4321',
            filledByExtension: false,
            dataType: null,
          },
        ],
      },
    });
    expect(payload.fields[0]?.label).toBe('Sent to …, …');
  });
});

describe('a written record whose id fell off the list', () => {
  it('is not taken for never written while the vault is locked', async () => {
    const dropped = Array.from({ length: 500 }, (_, i) => `${i} https://other.example`);
    await fakeBrowser.storage.session.set({ if_written_submissions_v1: dropped });
    await clearCachedUnlockKey();
    expect(await removeSubmission('https://example.com', 1)).toBe(false);
  });
});
