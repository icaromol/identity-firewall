import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { classifyField, withCustomFields } from '../../background/firewall/classifier';
import {
  handleGetPendingRequest,
  handleSubmitFieldDecisions,
} from '../../background/firewall/handler';
import { disclosedParts, generateResponseValue } from '../../background/firewall/responseGenerator';
import { generateSyntheticValue } from '../../background/firewall/syntheticGenerator';
import { handleFormDetected } from '../../background/formDetection/handler';
import {
  deleteCustomField,
  saveCustomField,
  setPersonalData,
} from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { readVaultIndex } from '../../background/vault/storage';
import type { ClassifiedForm, DetectedField, PendingRequest } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import { useFirewallStore } from '../../stores/firewall.store';

const origin = 'https://example.com';
const site = normalizeOrigin(origin);
const rootSecret = new Uint8Array(32).fill(7);
const salt = new Uint8Array(16).fill(1);

function detected(overrides: Partial<DetectedField> = {}): DetectedField {
  return {
    tagName: 'input',
    type: 'text',
    name: null,
    id: null,
    required: true,
    autocomplete: null,
    ...overrides,
  };
}

const formOf = (...fields: DetectedField[]): ClassifiedForm => ({
  formIndex: 0,
  action: null,
  method: null,
  fields: fields.map(classifyField),
});

const detect = (...fields: DetectedField[]) =>
  handleFormDetected(
    {
      type: 'FORM_DETECTED',
      payload: {
        origin,
        url: `${origin}/apply`,
        detectedAt: 1000,
        forms: [{ formIndex: 0, action: null, method: null, fields }],
      },
    },
    { sender: {} } as Parameters<typeof handleFormDetected>[1],
  );

const pendingRequest = () =>
  handleGetPendingRequest({ type: 'GET_PENDING_REQUEST', payload: { origin } });

describe('classifying', () => {
  it.each(['constructor', '__proto__'])('ignores the autocomplete hint %s', (autocomplete) => {
    const field = classifyField(detected({ autocomplete, name: 'city' }));
    expect(field.fieldType).toBe('city');
  });

  it('matches a custom label in any script, ignoring case and accents', () => {
    const customs = [
      { id: 'cjk', label: '姓名' },
      { id: 'ru', label: 'Паспорт' },
      { id: 'pt', label: 'Órgão' },
    ];
    const form = formOf(
      detected({ label: '姓名 *' }),
      detected({ label: 'ПАСПОРТ:' }),
      detected({ name: 'orgao' }),
    );
    const matched = withCustomFields(form, customs).fields.map((f) => f.customField?.id);
    expect(matched).toEqual(['cjk', 'ru', 'pt']);
  });

  it('forgets a custom field that was deleted or renamed', () => {
    const custom = { id: 'c1', label: 'Mother name' };
    const form = withCustomFields(formOf(detected({ name: 'mother_name' })), [custom]);
    expect(form.fields[0]?.customField?.id).toBe('c1');
    for (const current of [[], [{ id: 'c1', label: 'Visa' }]]) {
      const field = withCustomFields(form, current).fields[0];
      expect(field?.customField).toBeUndefined();
      expect(field).toEqual(classifyField(detected({ name: 'mother_name' })));
    }
  });
});

describe('response values', () => {
  const value = (
    fieldType: 'city' | 'gender',
    real: string,
    options: { value: string; label: string }[],
  ) =>
    generateResponseValue(
      { fieldType, options },
      'real',
      { [fieldType]: real },
      site,
      rootSecret,
      salt,
    );

  it('does not count an empty part as disclosed', () => {
    const field = { fieldType: 'firstName' as const, parts: ['firstName', 'lastName'] as const };
    const data = { firstName: 'Ana', lastName: '' };
    expect(disclosedParts({ ...field, parts: [...field.parts] }, 'real', data)).toEqual([
      'firstName',
    ]);
    expect(disclosedParts({ fieldType: 'lastName' }, 'real', data)).toEqual([]);
  });

  it('keeps repeated words, their order and non-Latin letters when picking an option', async () => {
    const options = (...names: string[]) => names.map((n) => ({ value: n, label: n }));
    expect(await value('city', 'Baden-Baden', options('Baden', 'Baden-Baden'))).toBe('Baden-Baden');
    expect(await value('city', 'York New', options('New York'))).toBeNull();
    expect(await value('city', 'Москва', options('Казань', 'МОСКВА'))).toBe('МОСКВА');
    expect(await value('gender', 'Feminino', options('M', 'F'))).toBe('F');
  });

  it('has nothing to say to a <select> that offers nothing', async () => {
    for (const fieldType of ['city', 'email'] as const) {
      const field = { fieldType, options: [] };
      expect(
        await generateResponseValue(field, 'synthetic', {}, site, rootSecret, salt),
      ).toBeNull();
    }
  });

  it('picks the same synthetic option whatever order the page lists them in', async () => {
    const options = ['a', 'B', 'c', 'd', 'é', 'f', 'g'].map((v) => ({ value: v, label: v }));
    const pickFor = (list: typeof options) =>
      generateSyntheticValue('city', site, rootSecret, salt, list);
    const first = await pickFor(options);
    expect(await pickFor([...options].reverse())).toBe(first);
    expect(await pickFor([...options.slice(3), ...options.slice(0, 3)])).toBe(first);
  });
});

describe('the popup and the handler', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    setActivePinia(createPinia());
    await createRootIdentity('correct horse battery staple');
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ url: `${origin}/apply` } as never);
  });

  const addCustom = async (label: string, value: string) =>
    (await saveCustomField({ label, value })).customFields?.at(-1)?.id as string;

  const submit = (key: string, customFieldIds: Record<string, string>) =>
    handleSubmitFieldDecisions({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: { origin, tabId: 7, formIndex: 0, decisions: { [key]: 'real' }, customFieldIds },
    });

  async function expectNothingFilled(key: string, customFieldIds: Record<string, string>) {
    const sendMessage = vi.spyOn(fakeBrowser.tabs, 'sendMessage');
    expect(await submit(key, customFieldIds)).toEqual({ resolvedValues: {}, changed: true });
    expect(sendMessage).not.toHaveBeenCalled();
    expect((await readVaultIndex()).privacyLedger).toEqual([]);
  }

  it('fills nothing when another custom field now matches', async () => {
    const shown = await addCustom('Passport', 'X1');
    await addCustom('Passport number', 'X2');
    await detect(detected({ name: 'passport_number' }));
    await expectNothingFilled('0:passport_number', { '0:passport_number': shown });
  });

  it('fills nothing when a profile field became a custom one', async () => {
    await setPersonalData({ city: 'Recife' });
    await detect(detected({ name: 'city' }));
    await addCustom('City', 'Olinda');
    await expectNothingFilled('0:city', {});
  });

  it('fills nothing when a custom field became a profile one', async () => {
    await setPersonalData({ city: 'Recife' });
    const shown = await addCustom('City', 'Olinda');
    await detect(detected({ name: 'city' }));
    await deleteCustomField(shown);
    await expectNothingFilled('0:city', { '0:city': shown });
  });

  it('offers Real per occurrence, only where the <select> has the value', async () => {
    await addCustom('Plan', 'Gold');
    const select = (values: string[]) =>
      detected({
        tagName: 'select',
        type: null,
        name: 'plan',
        options: values.map((v) => ({ value: v, label: v })),
      });
    await detect(select(['Silver']), select(['Gold']));

    const pending = await pendingRequest();
    expect(pending.availableCustomResponses).toEqual({
      '0:0:plan': ['deny'],
      '0:1:plan': ['real', 'deny'],
    });

    const store = useFirewallStore();
    store.applyPendingRequestData(pending);
    expect(store.fillByHand(pending.forms[0] as ClassifiedForm)).toEqual(['plan']);
  });

  it('sends the shown id, and drops the choice when the match changed', async () => {
    const shown = await addCustom('Passport', 'X1');
    await detect(detected({ name: 'passport_number' }));
    const store = useFirewallStore();
    store.origin = origin;
    store.tabId = 7;
    store.applyPendingRequestData(await pendingRequest());
    store.setDecision(0, '0:passport_number', 'real');

    const newer = await addCustom('Passport number', 'X2');
    const sent: unknown[] = [];
    vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async (message: {
      type: string;
    }) => {
      sent.push(message);
      const data: unknown =
        message.type === 'GET_PENDING_REQUEST'
          ? ((await pendingRequest()) satisfies PendingRequest)
          : await handleSubmitFieldDecisions(message as never);
      return { ok: true, data };
    }) as never);

    expect(await store.submitForm(0)).toBe(false);
    expect(sent[0]).toMatchObject({
      payload: { customFieldIds: { '0:passport_number': shown } },
    });
    expect(store.forms[0]?.fields[0]?.customField?.id).toBe(newer);
    expect(store.getDecision(0, '0:passport_number')).toBeUndefined();
    expect(store.submitErrors[0]).toMatch(/choose again/);
  });
});
