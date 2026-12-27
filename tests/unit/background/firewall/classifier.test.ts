import { describe, expect, it } from 'vitest';
import { classifyField, classifyForm } from '../../../../background/firewall/classifier';
import type { DetectedField, DetectedForm } from '../../../../shared/messages';

function field(overrides: Partial<DetectedField> = {}): DetectedField {
  return {
    tagName: 'input',
    type: 'text',
    name: null,
    id: null,
    required: false,
    autocomplete: null,
    ...overrides,
  };
}

describe('classifyField', () => {
  it('classifies input[type=email] as email, private sensitivity', () => {
    const result = classifyField(field({ type: 'email' }));
    expect(result.fieldType).toBe('email');
    expect(result.sensitivity).toBe('private');
  });

  it('classifies input[type=tel] as phone, sensitive sensitivity', () => {
    const result = classifyField(field({ type: 'tel' }));
    expect(result.fieldType).toBe('phone');
    expect(result.sensitivity).toBe('sensitive');
  });

  it('classifies autocomplete="bday" as birthDate', () => {
    const result = classifyField(field({ autocomplete: 'bday' }));
    expect(result.fieldType).toBe('birthDate');
    expect(result.sensitivity).toBe('sensitive');
  });

  it('classifies autocomplete="street-address" as the street line, joined', () => {
    const result = classifyField(field({ autocomplete: 'street-address' }));
    expect(result.fieldType).toBe('street');
    expect(result.parts).toEqual(['street', 'number', 'complement']);
  });

  it('classifies autocomplete="given-name" as the first name alone', () => {
    const result = classifyField(field({ autocomplete: 'given-name' }));
    expect(result.fieldType).toBe('firstName');
    expect(result.parts).toBeUndefined();
  });

  it('falls back to a name/id regex when type and autocomplete give no signal: id="cpf" -> nationalId, highlySensitive', () => {
    const result = classifyField(field({ id: 'cpf' }));
    expect(result.fieldType).toBe('nationalId');
    expect(result.sensitivity).toBe('highlySensitive');
  });

  it('matches Portuguese synonyms with diacritics: name="endereço" -> the whole address, joined', () => {
    const result = classifyField(field({ name: 'endereço' }));
    expect(result.fieldType).toBe('street');
    expect(result.parts).toEqual([
      'street',
      'number',
      'complement',
      'city',
      'state',
      'postalCode',
      'country',
    ]);
  });

  it('matches Portuguese synonym "telefone" -> phone', () => {
    const result = classifyField(field({ name: 'telefone' }));
    expect(result.fieldType).toBe('phone');
  });

  it('matches "full_name" (separator-split tokens) -> first and last name, joined', () => {
    const result = classifyField(field({ id: 'full_name' }));
    expect(result.fieldType).toBe('firstName');
    expect(result.parts).toEqual(['firstName', 'lastName']);
  });

  it.each([
    [{ autocomplete: 'country-name' }, 'country'],
    [{ autocomplete: 'country-name', name: 'country' }, 'country'],
    [{ autocomplete: 'organization', name: 'company-name' }, 'company'],
    [{ name: 'company_name' }, 'company'],
    [{ id: 'organization-name' }, 'company'],
    [{ name: 'nome_empresa' }, 'company'],
    [{ name: 'country_name' }, 'country'],
  ])("does not take %o for the person's name", (attributes, expected) => {
    expect(classifyField(field(attributes)).fieldType).toBe(expected);
  });

  it.each([
    [{ autocomplete: 'given-name', name: 'company[first_name]' }, 'firstName'],
    [{ autocomplete: 'name', name: 'organization[owner]' }, 'firstName'],
    [{ autocomplete: 'given-name', id: 'company-signup-first-name' }, 'firstName'],
    [{ autocomplete: 'family-name', name: 'nome', id: 'empresa-sobrenome' }, 'lastName'],
    [{ autocomplete: 'section-a shipping Given-Name', name: 'company_contact' }, 'firstName'],
  ])('lets a person autocomplete beat a company word: %o', (attributes, expected) => {
    expect(classifyField(field(attributes)).fieldType).toBe(expected);
  });

  it('still classifies a company e-mail and address by what they hold', () => {
    expect(classifyField(field({ name: 'company_email' })).fieldType).toBe('email');
    expect(classifyField(field({ name: 'company_address' })).fieldType).toBe('street');
  });

  it('does NOT misclassify "username" as name (no false substring match)', () => {
    const result = classifyField(field({ name: 'username' }));
    expect(result.fieldType).toBeNull();
    expect(result.sensitivity).toBeNull();
  });

  it('never classifies a password field, even when its name/id contains a synonym token (/code-review regression guard, Phase 5 M3)', () => {
    const result = classifyField(field({ type: 'password', id: 'reset_password_email' }));
    expect(result.fieldType).toBeNull();
    expect(result.sensitivity).toBeNull();
  });

  it.each(['hidden', 'submit', 'button', 'reset', 'image', 'file'])(
    'never classifies a type=%s field, even when its name/id contains a synonym token (/code-review regression guard, Phase 5 M3)',
    (type) => {
      const result = classifyField(field({ type, id: 'address_proof' }));
      expect(result.fieldType).toBeNull();
      expect(result.sensitivity).toBeNull();
    },
  );

  it('classifies an unrecognized field as null fieldType and null sensitivity', () => {
    const result = classifyField(field({ tagName: 'textarea', type: null, name: 'message' }));
    expect(result.fieldType).toBeNull();
    expect(result.sensitivity).toBeNull();
  });

  it('passes apparentlyRequired through directly from the raw required attribute', () => {
    expect(classifyField(field({ required: true })).apparentlyRequired).toBe(true);
    expect(classifyField(field({ required: false })).apparentlyRequired).toBe(false);
  });

  it('prioritizes input[type] over a conflicting name/id token', () => {
    // type=email wins even though the id would otherwise suggest phone.
    const result = classifyField(field({ type: 'email', id: 'telefone' }));
    expect(result.fieldType).toBe('email');
  });
});

describe('classifyForm', () => {
  it('classifies every field and preserves formIndex/action/method', () => {
    const form: DetectedForm = {
      formIndex: 2,
      action: '/signup',
      method: 'post',
      fields: [field({ type: 'email' }), field({ id: 'cpf' })],
    };

    const result = classifyForm(form);
    expect(result.formIndex).toBe(2);
    expect(result.action).toBe('/signup');
    expect(result.method).toBe('post');
    expect(result.fields.map((f) => f.fieldType)).toEqual(['email', 'nationalId']);
  });
});
