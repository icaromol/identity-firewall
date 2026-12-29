import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import * as aliasStorage from '../../../../background/alias/storage';
import {
  handleGetPendingRequest,
  handleSubmitFieldDecisions,
} from '../../../../background/firewall/handler';
import { generateSyntheticValue } from '../../../../background/firewall/syntheticGenerator';
import { handleFormDetected } from '../../../../background/formDetection/handler';
import { setHighTrustOrigin, setPolicy } from '../../../../background/policy/storage';
import { setPersonalData } from '../../../../background/vault/personalData/storage';
import { createRootIdentity } from '../../../../background/vault/setup';
import {
  clearCachedUnlockKey,
  readVaultIndex,
  updateVaultIndex,
  VaultLockedError,
} from '../../../../background/vault/storage';
import { bytesToBase64 } from '../../../../shared/bytes';
import type {
  FormDetectedMessage,
  GetPendingRequestMessage,
  SubmitFieldDecisionsMessage,
  UnlockInput,
} from '../../../../shared/messages';
import { normalizeOrigin } from '../../../../shared/origin';

const passphraseInput: Extract<UnlockInput, { unlockMethod: 'passphrase' }> = {
  unlockMethod: 'passphrase',
  passphrase: 'correct horse battery staple',
};

// A ctx with no sender.tab -- the badge-setting branch (tested in
// tests/unit/background/formDetection/handler.test.ts) is irrelevant here.
const noTabCtx = { sender: {} } as Parameters<typeof handleFormDetected>[1];

// shared/fieldKey.ts's getFieldKey() always index-prefixes its key
// ('0:email' for the first field, not bare 'email') so two same-named
// fields in one form can never collide -- every form built by
// detectEmailForm() below has exactly one field, at index 0.
const EMAIL_FIELD_KEY = '0:email';

async function detectEmailForm(origin: string) {
  const message: FormDetectedMessage = {
    type: 'FORM_DETECTED',
    payload: {
      origin,
      url: `${origin}/signup`,
      detectedAt: 1000,
      forms: [
        {
          formIndex: 0,
          action: null,
          method: null,
          fields: [
            {
              tagName: 'input',
              type: 'email',
              name: 'email',
              id: null,
              required: true,
              autocomplete: null,
            },
          ],
        },
      ],
    },
  };
  await handleFormDetected(message, noTabCtx);
}

describe('handleGetPendingRequest', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(passphraseInput.passphrase);
  });

  it('returns the classified forms and per-field availableResponses for a normalized origin', async () => {
    await detectEmailForm('https://Example.com:443');

    const message: GetPendingRequestMessage = {
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://example.com' },
    };
    const result = await handleGetPendingRequest(message);

    expect(result?.forms).toEqual([
      {
        formIndex: 0,
        action: null,
        method: null,
        fields: [
          {
            tagName: 'input',
            type: 'email',
            name: 'email',
            id: null,
            required: true,
            autocomplete: null,
            fieldType: 'email',
            sensitivity: 'private',
            apparentlyRequired: true,
          },
        ],
      },
    ]);
    // No PersonalData.email set yet, no alias provider configured --
    // real and alias are both excluded.
    expect(result?.availableResponses['0:0:email']).toEqual([
      'alias',
      'synthetic',
      'persona',
      'deny',
    ]);
  });

  it('includes Real once PersonalData actually has a value for that field', async () => {
    await detectEmailForm('https://example.com');
    await setPersonalData({ email: 'user@example.com' });

    const result = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://example.com' },
    });

    expect(result?.availableResponses['0:0:email']).toEqual([
      'real',
      'alias',
      'synthetic',
      'persona',
      'deny',
    ]);
  });

  it('returns an empty-forms response (never null) for an origin with nothing detected this session -- isHighTrustOrigin must still be reported', async () => {
    const message: GetPendingRequestMessage = {
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://nothing-here.example' },
    };
    const result = await handleGetPendingRequest(message);
    expect(result.forms).toEqual([]);
    expect(result.isHighTrustOrigin).toBe(false);
  });

  it('reports isHighTrustOrigin: true even when no form has been detected this session (a /code-review finding)', async () => {
    await setHighTrustOrigin('https://gov.example', true);

    const result = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://gov.example' },
    });

    expect(result.forms).toEqual([]);
    expect(result.isHighTrustOrigin).toBe(true);
  });

  it('reports isHighTrustOrigin and forces "ask" for a field even with a matching real policy', async () => {
    await detectEmailForm('https://gov.example');
    await setPersonalData({ email: 'user@example.com' });
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'email', action: 'real' });
    await setHighTrustOrigin('https://gov.example', true);

    const result = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://gov.example' },
    });

    expect(result?.isHighTrustOrigin).toBe(true);
    expect(result?.resolvedActions['0:0:email']).toBe('ask');
  });

  it('forces "ask" with a stored real policy on an automatic safe mode origin, with no manual flag', async () => {
    await detectEmailForm('https://www.receita.gov.br');
    await setPersonalData({ email: 'user@example.com' });
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'email', action: 'real' });
    await setPolicy({
      scope: { kind: 'origin', origin: 'https://www.receita.gov.br' },
      fieldType: 'email',
      action: 'real',
    });

    const result = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://www.receita.gov.br' },
    });

    expect(result.isHighTrustOrigin).toBe(true);
    expect(result.resolvedActions['0:0:email']).toBe('ask');
  });

  it('reports isHighTrustOrigin: false for an ordinary origin', async () => {
    await detectEmailForm('https://example.com');

    const result = await handleGetPendingRequest({
      type: 'GET_PENDING_REQUEST',
      payload: { origin: 'https://example.com' },
    });

    expect(result?.isHighTrustOrigin).toBe(false);
  });
});

describe('handleSubmitFieldDecisions', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(passphraseInput.passphrase);
    // fakeBrowser.tabs.get resolves to `undefined` for any id it doesn't
    // know about (no in-memory tab was ever created) rather than throwing
    // the way real chrome.tabs.get does for a closed tab -- mocked here so
    // every test in this block gets a tab whose url matches the origin
    // its own FORM_DETECTED call used, confirming the new tab-origin
    // re-check (a /code-review finding) doesn't mask what each test is
    // actually trying to verify.
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://example.com/signup',
    } as never);
  });

  it('resolves a Real decision from PersonalData and relays AUTOFILL_FIELDS to the given tab', async () => {
    await detectEmailForm('https://example.com');
    await setPersonalData({ email: 'user@example.com' });

    // fakeBrowser.tabs.sendMessage has no in-memory implementation (see
    // @webext-core/fake-browser's own thrown message) -- mocked directly,
    // matching tests/unit/stores/vault.store.test.ts's established
    // convention for other not-yet-implemented fakeBrowser APIs.
    const sendMessageSpy = vi
      .spyOn(fakeBrowser.tabs, 'sendMessage')
      .mockImplementation(async (_tabId, message) =>
        Object.keys((message as { payload: { values: object } }).payload.values),
      );

    const message: SubmitFieldDecisionsMessage = {
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: 'https://example.com',
        tabId: 42,
        formIndex: 0,
        decisions: { [EMAIL_FIELD_KEY]: 'real' },
      },
    };
    const result = await handleSubmitFieldDecisions(message);

    expect(result.resolvedValues).toEqual({ [EMAIL_FIELD_KEY]: 'user@example.com' });
    expect(sendMessageSpy).toHaveBeenCalledWith(42, {
      type: 'AUTOFILL_FIELDS',
      payload: {
        formIndex: 0,
        values: { [EMAIL_FIELD_KEY]: 'user@example.com' },
        userClicked: true,
        origin: 'https://example.com',
      },
    });
  });

  it('omits a Deny decision from resolvedValues and from the relayed values', async () => {
    await detectEmailForm('https://example.com');
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (_tabId, message) =>
      Object.keys((message as { payload: { values: object } }).payload.values),
    );

    const result = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: 'https://example.com',
        tabId: 1,
        formIndex: 0,
        decisions: { [EMAIL_FIELD_KEY]: 'deny' },
      },
    });

    expect(result.resolvedValues).toEqual({});
  });

  it('rejects a response type the availability matrix does not allow for that field', async () => {
    await detectEmailForm('https://example.com'); // no PersonalData.email set

    await expect(
      handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin: 'https://example.com',
          tabId: 1,
          formIndex: 0,
          decisions: { [EMAIL_FIELD_KEY]: 'real' }, // real is not allowed -- no value on file
        },
      }),
    ).rejects.toThrow();
  });

  it('throws for an unknown formIndex', async () => {
    await detectEmailForm('https://example.com');

    await expect(
      handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: { origin: 'https://example.com', tabId: 1, formIndex: 99, decisions: {} },
      }),
    ).rejects.toThrow();
  });

  it('refuses to autofill when the tab has navigated away from the origin the decisions were made for', async () => {
    await detectEmailForm('https://example.com');
    await setPersonalData({ email: 'user@example.com' });

    // The tab is now showing a DIFFERENT origin than the one this
    // SUBMIT_FIELD_DECISIONS call claims -- simulates the popup staying
    // open across a navigation/redirect after origin/tabId were cached.
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({
      url: 'https://attacker.example/',
    } as never);

    await expect(
      handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin: 'https://example.com',
          tabId: 1,
          formIndex: 0,
          decisions: { [EMAIL_FIELD_KEY]: 'real' },
        },
      }),
    ).rejects.toThrow(/no longer showing origin/);
  });

  it('refuses to autofill when the tab no longer exists', async () => {
    await detectEmailForm('https://example.com');
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue(undefined as never);

    await expect(
      handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin: 'https://example.com',
          tabId: 1,
          formIndex: 0,
          decisions: { [EMAIL_FIELD_KEY]: 'deny' },
        },
      }),
    ).rejects.toThrow(/no longer showing origin/);
  });

  it('records a Privacy Ledger entry reflecting the manual decision', async () => {
    await detectEmailForm('https://example.com');
    await setPersonalData({ email: 'user@example.com' });
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (_tabId, message) =>
      Object.keys((message as { payload: { values: object } }).payload.values),
    );

    await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: 'https://example.com',
        tabId: 1,
        formIndex: 0,
        decisions: { [EMAIL_FIELD_KEY]: 'real' },
      },
    });

    const { privacyLedger } = await readVaultIndex();
    expect(privacyLedger).toHaveLength(1);
    expect(privacyLedger[0]).toMatchObject({
      origin: 'https://example.com',
      requestedFields: ['email'],
      disclosedFields: { email: 'real' },
      deniedFields: [],
      authorizationMethod: null,
    });
  });

  it('reports and records only what the content script says it wrote', async () => {
    await detectEmailForm('https://example.com');
    await setPersonalData({ email: 'user@example.com' });
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue([] as never);

    const result = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: 'https://example.com',
        tabId: 1,
        formIndex: 0,
        decisions: { [EMAIL_FIELD_KEY]: 'real' },
      },
    });

    expect(result.resolvedValues).toEqual({});
    expect((await readVaultIndex()).privacyLedger[0]).toMatchObject({
      requestedFields: ['email'],
      disclosedFields: {},
      deniedFields: [],
    });
  });

  it('records a field with no decision made as denied in the Privacy Ledger', async () => {
    await detectEmailForm('https://example.com');
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (_tabId, message) =>
      Object.keys((message as { payload: { values: object } }).payload.values),
    );

    await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: { origin: 'https://example.com', tabId: 1, formIndex: 0, decisions: {} },
    });

    const { privacyLedger } = await readVaultIndex();
    expect(privacyLedger[0]).toMatchObject({
      requestedFields: ['email'],
      disclosedFields: {},
      deniedFields: ['email'],
    });
  });

  it('sends nothing to the tab when the vault locks while the alias request fails', async () => {
    await handleFormDetected(
      {
        type: 'FORM_DETECTED',
        payload: {
          origin: 'https://example.com',
          url: 'https://example.com/signup',
          detectedAt: 1000,
          forms: [
            {
              formIndex: 0,
              action: null,
              method: null,
              fields: ['name', 'email'].map((name) => ({
                tagName: 'input',
                type: name === 'email' ? 'email' : 'text',
                name,
                id: null,
                required: true,
                autocomplete: name,
              })),
            },
          ],
        },
      },
      noTabCtx,
    );
    await setPersonalData({ firstName: 'Fulana Sintetica' });
    const sendMessageSpy = vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockResolvedValue([] as never);
    const aliasSpy = vi.spyOn(aliasStorage, 'getOrCreateSiteAlias').mockImplementation(async () => {
      await clearCachedUnlockKey();
      throw new Error('addy.io rate limit');
    });

    await expect(
      handleSubmitFieldDecisions({
        type: 'SUBMIT_FIELD_DECISIONS',
        payload: {
          origin: 'https://example.com',
          tabId: 1,
          formIndex: 0,
          decisions: { '0:name': 'real', '1:email': 'alias' },
        },
      }),
    ).rejects.toThrow(VaultLockedError);
    expect(aliasSpy).toHaveBeenCalled();
    expect(sendMessageSpy).not.toHaveBeenCalled();
    aliasSpy.mockRestore();
  });

  it("derives a fake value from an imported site's own root and salt", async () => {
    const origin = 'https://example.com';
    const root = new Uint8Array(32).fill(1);
    const salt = new Uint8Array(32).fill(2);
    await updateVaultIndex((draft) => ({
      ...draft,
      siteRoots: {
        [origin]: { rootSecretB64: bytesToBase64(root), saltB64: bytesToBase64(salt) },
      },
    }));
    await detectEmailForm(origin);
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async (_tabId, message) =>
      Object.keys((message as { payload: { values: object } }).payload.values),
    );

    const result = await handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin,
        tabId: 1,
        formIndex: 0,
        decisions: { [EMAIL_FIELD_KEY]: 'synthetic' },
      },
    });

    expect(result.resolvedValues).toEqual({
      [EMAIL_FIELD_KEY]: await generateSyntheticValue('email', normalizeOrigin(origin), root, salt),
    });
  });
});
