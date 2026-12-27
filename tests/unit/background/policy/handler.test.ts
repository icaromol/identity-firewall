import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  handleDeletePolicy,
  handleGetAllExposure,
  handleGetPolicies,
  handleGetPrivacyLedger,
  handleSetHighTrustOrigin,
  handleSetPolicy,
} from '../../../../background/policy/handler';
import { recordDisclosure } from '../../../../background/policy/ledger';
import { handleFieldsSubmitted } from '../../../../background/policy/submissions';
import { setAppSettings } from '../../../../background/settings/storage';
import { createRootIdentity } from '../../../../background/vault/setup';
import type { UnlockInput } from '../../../../shared/messages';

const passphraseInput: Extract<UnlockInput, { unlockMethod: 'passphrase' }> = {
  unlockMethod: 'passphrase',
  passphrase: 'correct horse battery staple',
};

describe('policy handlers', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });
    await createRootIdentity(passphraseInput.passphrase);
  });

  it('handleGetPolicies/handleSetPolicy/handleDeletePolicy round-trip through the message handlers', async () => {
    expect((await handleGetPolicies({ type: 'GET_POLICIES' })).policies).toEqual([]);

    const rule = {
      scope: { kind: 'global' as const },
      fieldType: 'phone' as const,
      action: 'deny' as const,
    };
    const afterSet = await handleSetPolicy({ type: 'SET_POLICY', payload: rule });
    expect(afterSet).toEqual([rule]);
    expect((await handleGetPolicies({ type: 'GET_POLICIES' })).policies).toEqual([rule]);

    const afterDelete = await handleDeletePolicy({
      type: 'DELETE_POLICY',
      payload: { scope: { kind: 'global' }, fieldType: 'phone' },
    });
    expect(afterDelete).toEqual([]);
  });

  // Phase 7 Part A M5 -- GET_POLICIES now also returns, per field, which
  // ResponseType choices the Personal Data tab's dropdowns should offer --
  // computed server-side (background/firewall/responseAvailability.ts),
  // same source of truth SUBMIT_FIELD_DECISIONS already re-validates
  // against, not a second client-side copy.
  it('handleGetPolicies computes availableResponses per field from the (empty) PersonalData', async () => {
    const { availableResponses } = await handleGetPolicies({ type: 'GET_POLICIES' });

    // No PersonalData set and no alias provider configured in this test --
    // 'real' is excluded; nationalId (highlySensitive)
    // never offers synthetic at all.
    expect(availableResponses.email).toEqual(['synthetic', 'deny', 'alias']);
    expect(availableResponses.nationalId).toEqual(['deny']);
  });

  it('handleSetHighTrustOrigin round-trips through the message handler', async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://gov.example/',
    } as never);

    const result = await handleSetHighTrustOrigin({
      type: 'SET_HIGH_TRUST_ORIGIN',
      payload: { origin: 'https://gov.example', tabId: 1, isHighTrust: true },
    });
    expect(result).toEqual(['https://gov.example']);
  });

  it('handleSetHighTrustOrigin refuses when the tab has navigated away from the claimed origin', async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://attacker.example/',
    } as never);

    await expect(
      handleSetHighTrustOrigin({
        type: 'SET_HIGH_TRUST_ORIGIN',
        payload: { origin: 'https://gov.example', tabId: 1, isHighTrust: true },
      }),
    ).rejects.toThrow(/no longer showing origin/);
  });

  it('handleGetPrivacyLedger returns only entries for the requested (normalized) origin', async () => {
    await recordDisclosure('https://Example.com:443', ['email'], { email: 'real' }, []);
    await recordDisclosure('https://other.example', ['phone'], {}, ['phone']);

    const result = await handleGetPrivacyLedger({
      type: 'GET_PRIVACY_LEDGER',
      payload: { origin: 'https://example.com' },
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ origin: 'https://example.com', requestedFields: ['email'] });
  });

  it('handleGetPrivacyLedger returns an empty array for an origin with no history', async () => {
    const result = await handleGetPrivacyLedger({
      type: 'GET_PRIVACY_LEDGER',
      payload: { origin: 'https://nothing-here.example' },
    });
    expect(result).toEqual([]);
  });

  it('handleGetAllExposure returns ledger and history across every origin, unfiltered', async () => {
    await recordDisclosure('https://example.com', ['email'], { email: 'real' }, []);
    await recordDisclosure('https://other.example', ['phone'], {}, ['phone']);
    await handleFieldsSubmitted({
      type: 'FIELDS_SUBMITTED',
      payload: {
        origin: 'https://example.com',
        fields: [{ label: 'Mail', filledByExtension: true, dataType: 'email' }],
      },
    });

    const { entries, submissions } = await handleGetAllExposure({ type: 'GET_ALL_EXPOSURE' });

    expect(entries.map((entry) => entry.origin)).toEqual([
      'https://example.com',
      'https://other.example',
    ]);
    expect(submissions.map((entry) => entry.origin)).toEqual(['https://example.com']);
  });

  it('handleGetAllExposure returns empty lists when nothing has been recorded', async () => {
    const result = await handleGetAllExposure({ type: 'GET_ALL_EXPOSURE' });
    expect(result).toEqual({ entries: [], submissions: [] });
  });
});
