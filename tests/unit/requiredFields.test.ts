// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { classifyField, classifyForm } from '../../background/firewall/classifier';
import { availableResponses } from '../../background/firewall/responseAvailability';
import { defaultAction } from '../../background/policy/defaultBehaviour';
import { resolveFieldPolicy, resolvePolicy } from '../../background/policy/resolve';
import { extractForms } from '../../content/formDetection';
import { getFieldKey } from '../../shared/fieldKey';
import type { ClassifiedForm, DetectedField } from '../../shared/messages';
import type {
  DefaultBehaviour,
  PersonalData,
  PersonalDataFieldName,
  PolicyAction,
  ResponseType,
} from '../../shared/vault-schema';
import { useFirewallStore } from '../../stores/firewall.store';

const ORIGIN = 'https://vendor.example';

interface Labels {
  firstName: string;
  lastName: string;
  jobTitle: string;
  company: string;
  email: string;
  country: string;
  state: string;
  volume: string;
}

const ENGLISH: Labels = {
  firstName: 'First name *',
  lastName: 'Last name',
  jobTitle: 'Job title',
  company: 'Company *',
  email: 'E-mail *',
  country: 'Country *',
  state: 'State',
  volume: 'Annual volume *',
};

const PORTUGUESE: Labels = {
  firstName: 'Primeiro nome *',
  lastName: 'Sobrenome',
  jobTitle: 'Cargo',
  company: 'Empresa *',
  email: 'E-mail *',
  country: 'País *',
  state: 'Estado',
  volume: 'Volume anual *',
};

// Names and ids say nothing, so only the visible label can tell the fields apart.
// Required by an asterisk, by aria-required (last name) and by the attribute
// (job title, country, volume); the state is optional.
function fixture(labels: Labels): string {
  return `
    <form>
      <label for="f1">${labels.firstName}</label>
      <input id="f1" name="input_1" type="text" />
      <label for="f2">${labels.lastName}</label>
      <input id="f2" name="input_2" type="text" aria-required="true" />
      <label for="f3">${labels.jobTitle}</label>
      <input id="f3" name="input_3" type="text" required />
      <label for="f4">${labels.company}</label>
      <input id="f4" name="input_4" type="text" />
      <label for="f5">${labels.email}</label>
      <input id="f5" name="input_5" type="text" />
      <label for="f6">${labels.country}</label>
      <select id="f6" name="input_6" required>
        <option value="">Select…</option>
        <option value="BR">Brazil</option>
        <option value="US">United States</option>
      </select>
      <label for="f7">${labels.state}</label>
      <select id="f7" name="input_7">
        <option value="">Select…</option>
        <option value="SP">São Paulo</option>
        <option value="RJ">Rio de Janeiro</option>
      </select>
      <label for="f8">${labels.volume}</label>
      <select id="f8" name="input_8" required>
        <option value="">Select…</option>
        <option value="small">Under 1,000</option>
        <option value="large">1,000 or more</option>
      </select>
      <button type="submit">Send</button>
    </form>
  `;
}

const TYPES = [
  'firstName',
  'lastName',
  'jobTitle',
  'company',
  'email',
  'country',
  'state',
  null,
] satisfies (PersonalDataFieldName | null)[];

function detect(labels: Labels): ClassifiedForm {
  document.body.innerHTML = fixture(labels);
  const [form] = extractForms(document);
  if (!form) throw new Error('fixture has no form');
  return classifyForm(form);
}

const plain: DetectedField = {
  tagName: 'input',
  type: 'text',
  name: null,
  id: null,
  required: false,
  autocomplete: null,
};

beforeEach(() => {
  document.body.innerHTML = '';
  setActivePinia(createPinia());
});

describe('recognising a field by its label', () => {
  for (const [language, labels] of [
    ['English', ENGLISH],
    ['Portuguese', PORTUGUESE],
  ] as const) {
    it(`recognises the fixture's fields from their ${language} labels`, () => {
      const form = detect(labels);
      expect(form.fields.map((field) => field.fieldType)).toEqual(TYPES);
      expect(form.fields.map((field) => field.parts)).toEqual(TYPES.map(() => undefined));
    });
  }

  it('does not read a question about a business as a name, a company or anything else', () => {
    for (const label of [
      'Where is your business based?',
      'Onde fica o seu negócio?',
      'Business name',
      'Nome fantasia',
    ]) {
      expect(classifyField({ ...plain, label }).fieldType).toBeNull();
    }
    expect(classifyField({ ...plain, name: 'name', label: 'Business name' }).fieldType).toBeNull();
  });

  it('lets the name, id and autocomplete hint win over the label', () => {
    expect(classifyField({ ...plain, name: 'email', label: 'Company *' }).fieldType).toBe('email');
  });

  it('never reads a checkbox or a radio as data from its label', () => {
    for (const type of ['checkbox', 'radio']) {
      expect(
        classifyField({ ...plain, type, label: 'Send me e-mail offers' }).fieldType,
      ).toBeNull();
    }
  });
});

describe('what counts as required', () => {
  it('is the required attribute, aria-required or an asterisk in the label', () => {
    const form = detect(ENGLISH);
    expect(form.fields.map((field) => field.apparentlyRequired)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      true,
    ]);
  });

  it('keeps aria-required="false" optional', () => {
    document.body.innerHTML = `<form><input name="nick" aria-required="false" /></form>`;
    expect(extractForms(document)[0]?.fields[0]?.required).toBe(false);
  });
});

// What the popup starts each field on: the Policy Engine's answer, else the
// default behaviour's, the same way background/firewall/handler.ts computes them.
function openPopup(
  form: ClassifiedForm,
  behaviour: DefaultBehaviour,
  personalData: PersonalData,
  isHighTrustOrigin = false,
) {
  const available: Partial<Record<PersonalDataFieldName, ResponseType[]>> = {};
  const resolved: Partial<Record<PersonalDataFieldName, PolicyAction>> = {};
  const defaults: Partial<Record<PersonalDataFieldName, PolicyAction>> = {};
  for (const field of form.fields) {
    if (!field.fieldType) continue;
    const recognised = { ...field, fieldType: field.fieldType };
    available[field.fieldType] = availableResponses(
      field.fieldType,
      personalData[field.fieldType] !== undefined,
    );
    resolved[field.fieldType] = resolveFieldPolicy(
      ORIGIN,
      recognised,
      [],
      isHighTrustOrigin,
      false,
      field.apparentlyRequired,
    );
    if (resolved[field.fieldType] !== 'ask') continue;
    const action = defaultAction(
      behaviour,
      ORIGIN,
      recognised,
      [],
      isHighTrustOrigin,
      available[field.fieldType] ?? [],
    );
    if (action) defaults[field.fieldType] = action;
  }
  const store = useFirewallStore();
  store.applyPendingRequestData({
    forms: [form],
    autoFilled: [],
    availableResponses: available,
    availableCustomResponses: {},
    resolvedActions: resolved,
    defaultActions: defaults,
    isHighTrustOrigin,
    aliasReady: false,
  });
  const decisions = form.fields.map((field, index) =>
    store.getDecision(form.formIndex, getFieldKey(field, index)),
  );
  return { store, decisions };
}

describe('a required field with a known type never starts on Deny', () => {
  const personalData: PersonalData = { firstName: 'Ada', country: 'BR' };

  it('starts every required field on an answer, and the optional state on Deny', () => {
    const form = detect(ENGLISH);
    const expected: Record<DefaultBehaviour, (ResponseType | undefined)[]> = {
      aliasAndFake: [
        'synthetic',
        'synthetic',
        'synthetic',
        'synthetic',
        'alias',
        'synthetic',
        'deny',
        undefined,
      ],
      real: ['real', 'synthetic', 'synthetic', 'synthetic', 'alias', 'real', 'deny', undefined],
      deny: [
        'synthetic',
        'synthetic',
        'synthetic',
        'synthetic',
        'alias',
        'synthetic',
        'deny',
        undefined,
      ],
      ask: [undefined, undefined, undefined, undefined, undefined, undefined, 'deny', undefined],
    };
    for (const behaviour of Object.keys(expected) as DefaultBehaviour[]) {
      setActivePinia(createPinia());
      expect(openPopup(form, behaviour, personalData).decisions).toEqual(expected[behaviour]);
    }
  });

  it('asks visibly on a safe-mode site', () => {
    const { decisions } = openPopup(detect(ENGLISH), 'aliasAndFake', personalData, true);
    expect(decisions).toEqual([...Array(6).fill(undefined), 'deny', undefined]);
  });

  it('asks visibly for a required national ID', () => {
    const form = classifyForm({
      formIndex: 0,
      action: null,
      method: null,
      fields: [{ ...plain, name: 'cpf', required: true }],
    });
    for (const behaviour of ['aliasAndFake', 'real', 'deny'] as const) {
      setActivePinia(createPinia());
      expect(openPopup(form, behaviour, { nationalId: '123' }).decisions).toEqual([undefined]);
    }
  });

  it('asks for a required phone instead of denying it, and still denies an optional one', () => {
    expect(resolvePolicy(ORIGIN, 'phone', [], false, false, true)).toBe('ask');
    expect(resolvePolicy(ORIGIN, 'phone', [], false, false, false)).toBe('deny');
  });
});

describe('Fill by hand', () => {
  it('lists the required fields that are not recognised', () => {
    const { store } = openPopup(detect(ENGLISH), 'aliasAndFake', {});
    expect(store.fillByHand(store.forms[0] as ClassifiedForm)).toEqual(['Annual volume *']);
  });

  it('lists a required field that has no value to give, and not an optional one', () => {
    const form = classifyForm({
      formIndex: 0,
      action: null,
      method: null,
      fields: [
        { ...plain, name: 'cpf', required: true, label: 'CPF' },
        { ...plain, name: 'documento', label: 'Documento' },
        { ...plain, name: 'notes', label: 'Notes' },
      ],
    });
    const { store } = openPopup(form, 'aliasAndFake', {});
    expect(store.fillByHand(form)).toEqual(['CPF']);
    setActivePinia(createPinia());
    expect(openPopup(form, 'aliasAndFake', { nationalId: '123' }).store.fillByHand(form)).toEqual(
      [],
    );
  });

  it('lists a radio group once, and never a button or a hidden input', () => {
    const form = classifyForm({
      formIndex: 0,
      action: null,
      method: null,
      fields: [
        { ...plain, type: 'radio', name: 'plan', required: true, label: 'Plan' },
        { ...plain, type: 'radio', name: 'plan', required: true, label: 'Plan' },
        { ...plain, type: 'hidden', name: 'token', required: true },
        { ...plain, type: 'submit', name: 'go', required: true },
      ],
    });
    expect(openPopup(form, 'aliasAndFake', {}).store.fillByHand(form)).toEqual(['Plan']);
  });
});
