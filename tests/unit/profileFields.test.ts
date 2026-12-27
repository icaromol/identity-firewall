import { describe, expect, it } from 'vitest';
import { classifyField } from '../../background/firewall/classifier';
import { generateResponseValue } from '../../background/firewall/responseGenerator';
import { generateSyntheticValue } from '../../background/firewall/syntheticGenerator';
import { resolveFieldPolicy } from '../../background/policy/resolve';
import {
  conflictId,
  mergeVaults,
  resolveConflicts,
  type VaultSnapshot,
} from '../../background/vault/merge';
import { codeKeyOf, itemKey } from '../../background/vault/stamps';
import type { DetectedField, SelectOption } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import {
  PERSONAL_DATA_FIELD_DEFAULT_ACTION,
  PERSONAL_DATA_FIELD_LABELS,
  PERSONAL_DATA_FIELD_SENSITIVITY,
  PERSONAL_DATA_GROUPS,
  type PersonalData,
  type PersonalDataFieldName,
  PersonalDataFieldNameSchema,
  PersonalDataPatchSchema,
  type PolicyRule,
} from '../../shared/vault-schema';

const FIELDS = [
  'firstName',
  'lastName',
  'birthDate',
  'nationalId',
  'gender',
  'email',
  'phone',
  'website',
  'street',
  'number',
  'complement',
  'city',
  'state',
  'postalCode',
  'country',
  'company',
  'jobTitle',
];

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

const origin = normalizeOrigin('https://a.example');
const otherOrigin = normalizeOrigin('https://b.example');
const rootSecret = new Uint8Array(32).fill(7);
const salt = new Uint8Array(32).fill(3);

describe('the full profile', () => {
  it('is exactly the seventeen fields, with no name or address', () => {
    expect([...PersonalDataFieldNameSchema.options].sort()).toEqual([...FIELDS].sort());
    expect(Object.keys(PersonalDataPatchSchema.shape).sort()).toEqual([...FIELDS].sort());
    expect(PersonalDataFieldNameSchema.safeParse('name').success).toBe(false);
    expect(PersonalDataFieldNameSchema.safeParse('address').success).toBe(false);
  });

  it('groups every field once, as Personal, Contact, Address and Work', () => {
    expect(PERSONAL_DATA_GROUPS.map((group) => group.title)).toEqual([
      'Personal',
      'Contact',
      'Address',
      'Work',
    ]);
    expect(PERSONAL_DATA_GROUPS.flatMap((group) => group.fields).sort()).toEqual(
      [...FIELDS].sort(),
    );
  });

  it('gives every field a label, a sensitivity and a default action', () => {
    for (const fieldType of FIELDS) {
      const key = fieldType as PersonalDataFieldName;
      expect(PERSONAL_DATA_FIELD_LABELS[key]).toBeTruthy();
      expect(PERSONAL_DATA_FIELD_SENSITIVITY[key]).toBeTruthy();
      expect(PERSONAL_DATA_FIELD_DEFAULT_ACTION[key]).toBeTruthy();
    }
    expect(PERSONAL_DATA_FIELD_SENSITIVITY.nationalId).toBe('highlySensitive');
  });
});

describe('classifying the profile', () => {
  it.each([
    [{ autocomplete: 'given-name' }, 'firstName'],
    [{ autocomplete: 'family-name' }, 'lastName'],
    [{ autocomplete: 'bday' }, 'birthDate'],
    [{ autocomplete: 'sex' }, 'gender'],
    [{ autocomplete: 'tel' }, 'phone'],
    [{ autocomplete: 'url' }, 'website'],
    [{ autocomplete: 'address-line1' }, 'street'],
    [{ autocomplete: 'address-line2' }, 'complement'],
    [{ autocomplete: 'address-level2' }, 'city'],
    [{ autocomplete: 'address-level1' }, 'state'],
    [{ autocomplete: 'postal-code' }, 'postalCode'],
    [{ autocomplete: 'country' }, 'country'],
    [{ autocomplete: 'organization' }, 'company'],
    [{ autocomplete: 'organization-title' }, 'jobTitle'],
    [{ autocomplete: 'shipping billing postal-code' }, 'postalCode'],
    [{ type: 'url' }, 'website'],
  ])('reads the autocomplete %o as %s', (attributes, expected) => {
    expect(classifyField(field(attributes)).fieldType).toBe(expected);
  });

  it.each([
    ['first_name', 'firstName'],
    ['firstName', 'firstName'],
    ['sobrenome', 'lastName'],
    ['last-name', 'lastName'],
    ['nascimento', 'birthDate'],
    ['sexo', 'gender'],
    ['gender', 'gender'],
    ['whatsapp', 'phone'],
    ['website', 'website'],
    ['rua', 'street'],
    ['street_number', 'number'],
    ['numero', 'number'],
    ['complemento', 'complement'],
    ['cidade', 'city'],
    ['estado', 'state'],
    ['cep', 'postalCode'],
    ['zip_code', 'postalCode'],
    ['pais', 'country'],
    ['empresa', 'company'],
    ['company_name', 'company'],
    ['cargo', 'jobTitle'],
    ['job_title', 'jobTitle'],
    ['cpf', 'nationalId'],
  ])('reads the name %s as %s', (name, expected) => {
    expect(classifyField(field({ name })).fieldType).toBe(expected);
  });

  it('reads an id the same way as a name', () => {
    expect(classifyField(field({ id: 'codigo-postal-cep' })).fieldType).toBe('postalCode');
  });

  it('leaves a card number and a username alone', () => {
    expect(classifyField(field({ name: 'numero_cartao' })).fieldType).toBeNull();
    expect(classifyField(field({ name: 'user_name' })).fieldType).toBeNull();
  });

  it('gives a single full-name field both names', () => {
    for (const attributes of [{ autocomplete: 'name' }, { name: 'nome_completo' }]) {
      const result = classifyField(field(attributes));
      expect(result.fieldType).toBe('firstName');
      expect(result.parts).toEqual(['firstName', 'lastName']);
    }
  });

  it('gives a single address field the address parts', () => {
    const result = classifyField(field({ name: 'address' }));
    expect(result.parts).toEqual([
      'street',
      'number',
      'complement',
      'city',
      'state',
      'postalCode',
      'country',
    ]);
    expect(classifyField(field({ autocomplete: 'street-address' })).parts).toEqual([
      'street',
      'number',
      'complement',
    ]);
  });

  it('keeps national ID highly sensitive', () => {
    expect(classifyField(field({ name: 'cpf' })).sensitivity).toBe('highlySensitive');
  });
});

describe('joined values', () => {
  const data: PersonalData = {
    firstName: 'Ana',
    lastName: 'Lima',
    street: 'Rua A',
    number: '12',
    city: 'Recife',
  };

  const generate = (attributes: Partial<DetectedField>, response: 'real' | 'synthetic') =>
    generateResponseValue(
      classifyField(field(attributes)) as never,
      response,
      data,
      origin,
      rootSecret,
      salt,
    );

  it('writes first and last name into one field', async () => {
    expect(await generate({ name: 'fullname' }, 'real')).toBe('Ana Lima');
  });

  it('writes the address parts that are on file into one field', async () => {
    expect(await generate({ name: 'endereco' }, 'real')).toBe('Rua A, 12, Recife');
  });

  it('writes a joined synthetic value, the same for the same site', async () => {
    const first = await generate({ autocomplete: 'name' }, 'synthetic');
    expect(first).toBe(await generate({ autocomplete: 'name' }, 'synthetic'));
    expect(first?.split(' ')).toHaveLength(2);
  });

  it('answers a joined field automatically only when every part is answered alike', () => {
    const rule = (fieldType: 'firstName' | 'lastName', action: 'real' | 'deny'): PolicyRule => ({
      scope: { kind: 'global' },
      fieldType,
      action,
    });
    const fullName = classifyField(field({ autocomplete: 'name' })) as never;
    expect(
      resolveFieldPolicy('https://a.example', fullName, [rule('firstName', 'real')], false, false),
    ).toBe('ask');
    expect(
      resolveFieldPolicy(
        'https://a.example',
        fullName,
        [rule('firstName', 'real'), rule('lastName', 'real')],
        false,
        false,
      ),
    ).toBe('real');
  });
});

describe('a <select>', () => {
  const countries: SelectOption[] = [
    { value: 'AR', label: 'Argentina' },
    { value: 'BR', label: 'Brasil' },
    { value: 'PT', label: 'Portugal' },
  ];
  const genders: SelectOption[] = [
    { value: 'M', label: 'Masculino' },
    { value: 'F', label: 'Feminino' },
  ];

  it('fills the option the real value names, by its value or its label', async () => {
    const ask = (value: string, options: SelectOption[], fieldType: 'country' | 'gender') =>
      generateResponseValue(
        { fieldType, options },
        'real',
        { [fieldType]: value },
        origin,
        rootSecret,
        salt,
      );
    expect(await ask('BR', countries, 'country')).toBe('BR');
    expect(await ask('brasil', countries, 'country')).toBe('BR');
    expect(await ask('Female', genders, 'gender')).toBe('F');
    expect(await ask('male', genders, 'gender')).toBe('M');
  });

  it('fills nothing when no option matches', async () => {
    expect(
      await generateResponseValue(
        { fieldType: 'country', options: countries },
        'real',
        { country: 'Japan' },
        origin,
        rootSecret,
        salt,
      ),
    ).toBeNull();
  });

  it('picks one existing option for a synthetic value, the same for a site, varying between sites', async () => {
    const values = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const site = normalizeOrigin(`https://site${i}.example`);
      const pick = () => generateSyntheticValue('country', site, rootSecret, salt, countries);
      const value = await pick();
      expect(countries.map((o) => o.value)).toContain(value);
      expect(await pick()).toBe(value);
      values.add(value);
    }
    expect(values.size).toBeGreaterThan(1);
  });
});

describe('synthetic values', () => {
  it('exist for every field but national ID, stable per site', async () => {
    for (const fieldType of PersonalDataFieldNameSchema.options) {
      if (fieldType === 'nationalId') continue;
      const value = await generateSyntheticValue(fieldType, origin, rootSecret, salt);
      expect(value).not.toBe('');
      expect(await generateSyntheticValue(fieldType, origin, rootSecret, salt)).toBe(value);
    }
    await expect(generateSyntheticValue('nationalId', origin, rootSecret, salt)).rejects.toThrow();
  });

  it('differ between sites', async () => {
    const a = await generateSyntheticValue('phone', origin, rootSecret, salt);
    const b = await generateSyntheticValue('phone', otherOrigin, rootSecret, salt);
    expect(a).not.toBe(b);
  });
});

describe('merging the profile', () => {
  const snapshot = (personalData: PersonalData, stampAt: number): VaultSnapshot => ({
    index: {
      schemaVersion: 1,
      rootIdentity: { rootSecretB64: 'AAAA', createdAt: 0 },
      serviceIdentities: {},
      aliasProviderConfig: { provider: 'none' },
      policies: [],
      defaultBehaviour: 'aliasAndFake',
      privacyLedger: [],
      submissionHistory: [],
      highTrustOrigins: [],
      stamps: Object.fromEntries(
        Object.keys(personalData).map((key) => [
          itemKey.personal(key),
          { at: stampAt, id: `${key}-${stampAt}` },
        ]),
      ),
    },
    personalData,
    sitePayloads: {},
    conflicts: [],
    fixedAppSaltB64: 'salt',
  });

  it('keeps every new field from both sides and raises a difference for each that differs', () => {
    const mine = snapshot({ postalCode: '111', jobTitle: 'Dev', gender: 'F' }, 1);
    const theirs = snapshot({ postalCode: '222', company: 'Acme', website: 'https://x.test' }, 2);
    const merged = mergeVaults(mine, theirs);

    expect(merged.personalData.jobTitle).toBe('Dev');
    expect(merged.personalData.gender).toBe('F');
    expect(merged.personalData.company).toBe('Acme');
    expect(merged.personalData.website).toBe('https://x.test');
    expect(merged.personalData.postalCode).toBe('111');
    expect(merged.conflicts).toHaveLength(1);
    expect(merged.conflicts[0]?.item).toMatchObject({
      type: 'personal',
      field: 'postalCode',
      value: '222',
    });
  });

  it('resolves a difference in a new field with the other value', () => {
    const merged = mergeVaults(snapshot({ city: 'Lima' }, 1), snapshot({ city: 'Quito' }, 2));
    expect(merged.personalData.city).toBe('Lima');

    const resolved = resolveConflicts(
      merged,
      merged.conflicts.map((c) => conflictId(c, codeKeyOf(merged.index))),
      'other',
    );
    expect(resolved.personalData.city).toBe('Quito');
    expect(resolved.conflicts).toEqual([]);
  });
});
