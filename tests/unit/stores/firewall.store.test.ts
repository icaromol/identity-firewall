import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getFieldKey } from '../../../shared/fieldKey';
import { type ClassifiedForm, NO_PERSONA } from '../../../shared/messages';
import type { ResponseType } from '../../../shared/vault-schema';
import { useFirewallStore } from '../../../stores/firewall.store';

const activeTab = { id: 7, url: 'https://example.com/signup' };

// getFieldKey always index-prefixes (see shared/fieldKey.ts's own comment,
// added by a /code-review finding on same-named fields colliding) --
// sampleForms below has 'email' at index 0, 'newsletter' at index 1.
const emailKey = getFieldKey({ name: 'email', id: null }, 0);
const newsletterKey = getFieldKey({ name: 'newsletter', id: null }, 1);

function mockActiveTab() {
  // fakeBrowser.tabs.query's real in-memory implementation only knows
  // about tabs created via fakeBrowser.tabs.create -- mocked directly here
  // instead, matching session.store.test.ts's established convention for
  // fakeBrowser APIs that are awkward to drive through real state.
  vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValueOnce([activeTab] as never);
}

const sampleForms = [
  {
    formIndex: 0,
    action: null,
    method: null,
    fields: [
      {
        tagName: 'input' as const,
        type: 'email',
        name: 'email',
        id: null,
        required: true,
        autocomplete: null,
        fieldType: 'email' as const,
        sensitivity: 'private' as const,
        apparentlyRequired: true,
      },
      {
        tagName: 'input' as const,
        type: 'text',
        name: 'newsletter',
        id: null,
        required: false,
        autocomplete: null,
        fieldType: null,
        sensitivity: null,
        apparentlyRequired: false,
      },
    ],
  },
];

describe('useFirewallStore', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    setActivePinia(createPinia());
    // vi.spyOn on an already-mocked method doesn't reset its call history
    // on its own -- needed for the 'not.toHaveBeenCalled()' assertion
    // below to reflect only calls made within its own test.
    vi.restoreAllMocks();
  });

  it('derives origin/tabId from the active tab and loads forms + availableResponses', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: sampleForms, availableResponses: { '0:0:email': ['real', 'deny'] } },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.status).toBe('loaded');
    expect(store.origin).toBe('https://example.com');
    expect(store.tabId).toBe(7);
    expect(store.forms).toEqual(sampleForms);
    expect(store.availableResponses).toEqual({ '0:0:email': ['real', 'deny'] });
  });

  it('sets status to error when there is no active tab', async () => {
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValueOnce([] as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.status).toBe('error');
  });

  it('pre-fills a decision from resolvedActions when the Policy Engine resolves a field automatically', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: {
        forms: sampleForms,
        availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
        resolvedActions: { '0:0:email': 'real' },
      },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.getDecision(0, emailKey)).toBe('real');
    expect(store.getDecision(0, newsletterKey)).toBeUndefined(); // fieldType null -- untouched
  });

  it('defaults a field left at "ask" to \'deny\' -- the most privacy-preserving available response -- instead of leaving it blank', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: {
        forms: sampleForms,
        availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
        resolvedActions: { '0:0:email': 'ask' },
      },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.getDecision(0, emailKey)).toBe('deny');
  });

  it('does not default an "ask" field to deny when its availableResponses somehow omits deny', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: {
        forms: sampleForms,
        availableResponses: { '0:0:email': ['real'] }, // malformed/incomplete on purpose
        resolvedActions: { '0:0:email': 'ask' },
      },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.getDecision(0, emailKey)).toBeUndefined();
  });

  it('a manual choice for a field still left at "ask" survives a refresh, even though it started at the deny default', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        data: {
          forms: sampleForms,
          availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
          resolvedActions: {}, // ask -- defaults to 'deny'
          isHighTrustOrigin: false,
        },
      } as never)
      .mockResolvedValueOnce({ ok: true, data: ['https://example.com'] } as never)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          forms: sampleForms,
          availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
          resolvedActions: {}, // still ask after the refresh
          isHighTrustOrigin: true,
        },
      } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    expect(store.getDecision(0, emailKey)).toBe('deny'); // the default

    store.setDecision(0, emailKey, 'synthetic'); // the user's own manual override
    await store.toggleHighTrust();

    // Must still be the user's choice, not silently reset back to the
    // 'deny' default by the refresh's autoFilledKeys-clearing loop.
    expect(store.getDecision(0, emailKey)).toBe('synthetic');
  });

  it('applyDenyOptional only touches non-required fields', async () => {
    const formsWithOptionalEmail = [
      {
        formIndex: 0,
        action: null,
        method: null,
        fields: [
          {
            tagName: 'input' as const,
            type: 'email',
            name: 'email',
            id: null,
            required: false,
            autocomplete: null,
            fieldType: 'email' as const,
            sensitivity: 'private' as const,
            apparentlyRequired: false,
          },
          {
            tagName: 'input' as const,
            type: 'text',
            name: 'newsletter',
            id: null,
            required: false,
            autocomplete: null,
            fieldType: null,
            sensitivity: null,
            apparentlyRequired: false,
          },
        ],
      },
    ];
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: {
        forms: formsWithOptionalEmail,
        availableResponses: { '0:0:email': ['real', 'deny'] },
        // An explicit stored policy resolves this optional field to
        // 'real' rather than leaving it at 'ask' (which would already
        // auto-default to 'deny' on load per the privacy-default-picker
        // behavior above) -- this is the actual case applyDenyOptional
        // exists for: overriding a policy-resolved non-deny decision in
        // one click, not re-stating a decision that's already 'deny'.
        resolvedActions: { '0:0:email': 'real' },
      },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    expect(store.getDecision(0, emailKey)).toBe('real'); // policy-resolved, before the click

    const count = store.applyDenyOptional();

    expect(store.getDecision(0, emailKey)).toBe('deny');
    expect(count).toBe(1);
  });

  it('applyDenyOptional returns 0 when there are no optional fields to touch', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: sampleForms, availableResponses: { '0:0:email': ['real', 'deny'] } },
    } as never); // sampleForms' one classified field (email) is required

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.applyDenyOptional()).toBe(0);
  });

  it('submitForm sends only the decisions actually set for that form, scoped by tabId/origin', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: sampleForms, availableResponses: { '0:0:email': ['real', 'deny'] } },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    store.setDecision(0, emailKey, 'real');

    const submitSpy = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { resolvedValues: { [emailKey]: 'a@b.com' } },
    } as never);

    await store.submitForm(0);

    expect(submitSpy).toHaveBeenCalledWith({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: {
        origin: 'https://example.com',
        tabId: 7,
        formIndex: 0,
        decisions: { [emailKey]: 'real' },
        customFieldIds: {},
        personaIds: {},
      },
    });
    expect(store.submitErrors[0]).toBeUndefined();
  });

  async function submitWith(decision: ResponseType, data: object) {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: sampleForms, availableResponses: { '0:0:email': ['real', 'alias', 'deny'] } },
    } as never);
    const store = useFirewallStore();
    await store.fetchPendingRequest();
    store.setDecision(0, emailKey, decision);
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data,
    } as never);
    const applied = await store.submitForm(0);
    return { applied, error: store.submitErrors[0] };
  }

  it('submitForm is not a success when the page wrote none of the approved fields', async () => {
    const { applied, error } = await submitWith('real', { resolvedValues: {} });

    expect(applied).toBe(false);
    expect(error).toContain('Nothing was filled');
    expect(error).toContain('Reload the page');
  });

  it('submitForm does not blame only the e-mail when nothing at all was filled', async () => {
    const alias = await submitWith('alias', { resolvedValues: {}, aliasError: 'addy.io said no.' });

    expect(alias).toEqual({ applied: false, error: 'addy.io said no. Nothing was filled.' });
  });

  it('submitForm reports both reasons when the alias fails and the rest is not written', async () => {
    const twoFields = [
      {
        ...(sampleForms[0] as ClassifiedForm),
        fields: [
          ...(sampleForms[0] as ClassifiedForm).fields,
          {
            ...((sampleForms[0] as ClassifiedForm).fields[0] as ClassifiedForm['fields'][number]),
            name: 'full-name',
            id: null,
            fieldType: 'name' as const,
          },
        ],
      },
    ];
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: twoFields, availableResponses: {} },
    } as never);
    const store = useFirewallStore();
    await store.fetchPendingRequest();
    const [form] = twoFields;
    form?.fields.forEach((field, index) => {
      store.setDecision(
        0,
        getFieldKey(field, index),
        field.fieldType === 'name' ? 'real' : 'alias',
      );
    });
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { resolvedValues: {}, aliasError: 'addy.io said no.' },
    } as never);

    await store.submitForm(0);

    expect(store.submitErrors[0]).toMatch(/^addy\.io said no\. Nothing was filled: .*page changed/);
    expect(store.submitErrors[0]).not.toContain('e-mail field');
  });

  it('submitForm keeps every-field-denied free of errors', async () => {
    const result = await submitWith('deny', { resolvedValues: {} });

    expect(result).toEqual({ applied: true, error: undefined });
  });

  it('submitForm records a handler-level error without throwing', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: sampleForms, availableResponses: { '0:0:email': ['real', 'deny'] } },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    store.setDecision(0, emailKey, 'real');

    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: false,
      error: 'boom',
    } as never);

    await store.submitForm(0);

    expect(store.submitErrors[0]).toBe('boom');
  });

  it('scopes a submit error to the form that actually failed, not every pending form', async () => {
    const twoForms = [
      sampleForms[0] as ClassifiedForm,
      { formIndex: 1, action: null, method: null, fields: [] } as ClassifiedForm,
    ];
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: twoForms, availableResponses: { '0:0:email': ['real', 'deny'] } },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    store.setDecision(0, emailKey, 'real');

    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: false,
      error: 'form 0 failed',
    } as never);
    await store.submitForm(0);

    expect(store.submitErrors[0]).toBe('form 0 failed');
    expect(store.submitErrors[1]).toBeUndefined();
  });

  it('loads isHighTrustOrigin from the response', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: [], availableResponses: {}, isHighTrustOrigin: true },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    expect(store.isHighTrustOrigin).toBe(true);
  });

  it('toggleHighTrust sends SET_HIGH_TRUST_ORIGIN with the flipped value, then re-fetches without re-querying the tab', async () => {
    mockActiveTab();
    const sendMessageSpy = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        data: { forms: [], availableResponses: {}, isHighTrustOrigin: false },
      } as never)
      .mockResolvedValueOnce({ ok: true, data: ['https://example.com'] } as never)
      .mockResolvedValueOnce({
        ok: true,
        data: { forms: [], availableResponses: {}, isHighTrustOrigin: true },
      } as never);
    const tabsQuerySpy = vi.spyOn(fakeBrowser.tabs, 'query');

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    expect(store.isHighTrustOrigin).toBe(false);
    expect(tabsQuerySpy).toHaveBeenCalledTimes(1);

    await store.toggleHighTrust();

    // No second tabs.query -- tabId/origin are already known and don't
    // change just because safe mode toggled.
    expect(tabsQuerySpy).toHaveBeenCalledTimes(1);
    expect(sendMessageSpy).toHaveBeenNthCalledWith(2, {
      type: 'SET_HIGH_TRUST_ORIGIN',
      payload: { origin: 'https://example.com', tabId: 7, isHighTrust: true },
    });
    expect(store.isHighTrustOrigin).toBe(true);
    expect(store.highTrustError).toBeNull();
  });

  it("toggleHighTrust preserves a manually-set decision for a field the Policy Engine still leaves at 'ask'", async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        data: {
          forms: sampleForms,
          availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
          resolvedActions: {}, // email left at 'ask' -- no auto-fill
          isHighTrustOrigin: false,
        },
      } as never)
      .mockResolvedValueOnce({ ok: true, data: ['https://example.com'] } as never)
      .mockResolvedValueOnce({
        ok: true,
        data: {
          forms: sampleForms,
          availableResponses: { '0:0:email': ['real', 'synthetic', 'deny'] },
          resolvedActions: {}, // still 'ask' after toggling -- unrelated to this field
          isHighTrustOrigin: true,
        },
      } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();
    store.setDecision(0, emailKey, 'synthetic'); // the user's own manual choice

    await store.toggleHighTrust();

    expect(store.getDecision(0, emailKey)).toBe('synthetic');
  });

  it('toggleHighTrust records a handler-level error from SET_HIGH_TRUST_ORIGIN without throwing', async () => {
    mockActiveTab();
    vi.spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        data: { forms: [], availableResponses: {}, isHighTrustOrigin: false },
      } as never)
      .mockResolvedValueOnce({ ok: false, error: 'boom' } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    await store.toggleHighTrust();

    expect(store.highTrustError).toBe('boom');
    expect(store.isHighTrustOrigin).toBe(false); // unchanged -- the write failed
  });

  it('toggleHighTrust does nothing when a toggle is already in flight', async () => {
    mockActiveTab();
    const sendMessageSpy = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
      ok: true,
      data: { forms: [], availableResponses: {}, isHighTrustOrigin: false },
    } as never);

    const store = useFirewallStore();
    await store.fetchPendingRequest();

    store.togglingHighTrust = true;
    await store.toggleHighTrust();

    expect(sendMessageSpy).toHaveBeenCalledTimes(1); // only the initial fetch
  });

  it('toggleHighTrust does nothing when the origin is not yet known', async () => {
    const store = useFirewallStore();
    const sendMessageSpy = vi.spyOn(fakeBrowser.runtime, 'sendMessage');

    await store.toggleHighTrust();

    expect(sendMessageSpy).not.toHaveBeenCalled();
  });
});

describe('useFirewallStore identities', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    setActivePinia(createPinia());
    vi.restoreAllMocks();
  });

  const field = (name: string) => ({
    tagName: 'input' as const,
    type: 'text',
    name,
    id: null,
    required: true,
    autocomplete: null,
    fieldType: 'firstName' as const,
    sensitivity: 'sensitive' as const,
    apparentlyRequired: true,
  });
  const form = { formIndex: 0, action: null, method: null, fields: [field('a'), field('b')] };
  const data = (a: string, b: string, ids = ['A', 'B']) => ({
    forms: [form],
    autoFilled: [],
    availableResponses: {},
    availableCustomResponses: {},
    resolvedActions: { '0:0:a': 'persona' as const, '0:1:b': 'persona' as const },
    defaultActions: {},
    isHighTrustOrigin: false,
    aliasReady: false,
    personas: ids.map((id) => ({ id, name: id })),
    personaIds: { '0:0:a': a, '0:1:b': b },
  });

  it('takes a fresh automatic identity, and keeps a picked one only while it exists', () => {
    const store = useFirewallStore();
    store.applyPendingRequestData(data('A', 'A'));
    store.applyPendingRequestData(data('B', 'B'));
    expect(store.formPersonaId(form)).toBe('B');

    store.setFormPersona(form, 'A');
    store.applyPendingRequestData(data('B', 'B'));
    expect(store.formPersonaId(form)).toBe('A');

    store.applyPendingRequestData(data('B', 'B', ['B']));
    expect(store.formPersonaId(form)).toBe('B');
  });

  it('shows no identity and sends nothing while the fields differ', async () => {
    const store = useFirewallStore();
    store.origin = 'https://example.com';
    store.tabId = 7;
    store.applyPendingRequestData(data('A', 'B'));
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');

    expect(store.formPersonaId(form)).toBe('');
    expect(await store.submitForm(0)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(store.submitErrors[0]).toBe(NO_PERSONA);
  });
});
