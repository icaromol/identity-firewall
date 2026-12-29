import type { SelectOption } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import { BRAZIL_STATE_NAMES } from '../../shared/persona/br';
import type {
  Persona,
  PersonaCountry,
  PersonalData,
  PersonalDataFieldName,
  ResponseType,
} from '../../shared/vault-schema';
import { type FieldShape, partsOf, words } from './classifier';
import { generateSyntheticValue } from './syntheticGenerator';

// The parts a response actually discloses: a real value only has what is on file.
export function disclosedParts(
  field: FieldShape,
  responseType: ResponseType,
  personalData: PersonalData,
): PersonalDataFieldName[] {
  const parts = partsOf(field);
  return responseType === 'real' ? parts.filter((p) => personalData[p]) : parts;
}

const GENDER_WORDS: Record<string, string[]> = {
  male: ['m', 'male', 'man', 'masculino', 'masc', 'homem'],
  female: ['f', 'female', 'woman', 'feminino', 'fem', 'mulher'],
};

function normalized(fieldType: PersonalDataFieldName | null, text: string): string {
  const value = words(text).join(' ');
  if (fieldType !== 'gender') return value;
  return Object.entries(GENDER_WORDS).find(([, names]) => names.includes(value))?.[0] ?? value;
}

// The option the user's value names, by its value or its label; none when
// the site offers nothing that matches.
function optionFor(
  fieldType: PersonalDataFieldName | null,
  value: string,
  options: SelectOption[],
): string | null {
  const wanted = normalized(fieldType, value);
  if (wanted === '') return null;
  const option = options.find(
    (o) => normalized(fieldType, o.value) === wanted || normalized(fieldType, o.label) === wanted,
  );
  return option?.value ?? null;
}

const COUNTRY_LANGUAGE: Record<PersonaCountry, string> = {
  BR: 'pt',
  DE: 'de',
  FR: 'fr',
  GB: 'en',
  US: 'en',
};
const OTHER_CODES: Partial<Record<PersonaCountry, string>> = { GB: 'UK', US: 'USA' };

// The ways a list may write a value of an identity, the stored one first.
function spellings(part: PersonalDataFieldName, value: string, country: PersonaCountry): string[] {
  if (part === 'state' && country === 'BR') return [value, BRAZIL_STATE_NAMES[value] ?? ''];
  if (part !== 'country') return [value];
  const names = ['en', 'pt', COUNTRY_LANGUAGE[country]].map(
    (language) => new Intl.DisplayNames(language, { type: 'region' }).of(country) ?? '',
  );
  return [value, ...names, country, OTHER_CODES[country] ?? ''];
}

/** A custom field's value for a field: a dropdown takes the option it names, if any. */
export function customFieldValue(options: SelectOption[] | undefined, value: string) {
  return options ? optionFor(null, value, options) : value;
}

const join = (parts: PersonalDataFieldName[], values: string[]): string | null => {
  const text = values.filter(Boolean).join(parts.includes('firstName') ? ' ' : ', ');
  return text === '' ? null : text;
};

// Resolves one field's chosen ResponseType into the concrete value to
// autofill, or null meaning "fill/send nothing." Only ever called with a
// ResponseType responseAvailability.ts actually offered for that field --
// callers are expected to gate on availableResponses() first.
//
// async since ADR-016 (Phase 5 M6): the 'synthetic' branch derives its
// value deterministically per (origin, fieldType) via Web Crypto's HKDF,
// which has no synchronous form -- origin/rootSecret are only threaded
// through for that one branch's sake.
export async function generateResponseValue(
  field: FieldShape,
  responseType: ResponseType,
  personalData: PersonalData,
  origin: CanonicalOrigin,
  rootSecret: Uint8Array,
  salt?: Uint8Array,
): Promise<string | null> {
  const parts = partsOf(field);
  switch (responseType) {
    case 'real': {
      if (parts.length > 1) {
        return join(
          parts,
          parts.map((p) => personalData[p] ?? ''),
        );
      }
      const value = personalData[field.fieldType];
      if (!value) return null;
      return field.options ? optionFor(field.fieldType, value, field.options) : value;
    }
    case 'synthetic': {
      // A <select> offering nothing takes nothing.
      if (field.options?.length === 0) return null;
      const values = await Promise.all(
        parts.map((p) => generateSyntheticValue(p, origin, rootSecret, salt, field.options)),
      );
      return join(parts, values);
    }
    case 'deny':
      return null;
    case 'alias':
      // Needs the site's stored or newly created address, so callers resolve it
      // themselves (background/alias/storage.ts).
      throw new Error('An alias is not a generated value');
    case 'persona':
      throw new Error('An identity value needs its identity: use generatePersonaValue');
  }
}

/**
 * A field filled from an identity (ADR-035): each part the identity has, and a
 * generated value for the parts it has not. `fromPersona` lists the parts it gave.
 */
export async function generatePersonaValue(
  field: FieldShape,
  persona: Persona,
  origin: CanonicalOrigin,
  rootSecret: Uint8Array,
  salt?: Uint8Array,
): Promise<{ value: string | null; fromPersona: PersonalDataFieldName[] }> {
  if (field.options?.length === 0) return { value: null, fromPersona: [] };
  const own: Partial<Record<PersonalDataFieldName, string>> = persona.values;
  const parts = partsOf(field);
  const fromPersona: PersonalDataFieldName[] = [];
  const values = await Promise.all(
    parts.map((part) => {
      const value = own[part];
      const { options } = field;
      const chosen =
        value && options
          ? spellings(part, value, persona.country)
              .map((spelling) => optionFor(part, spelling, options))
              .find((option) => option !== null)
          : value;
      if (!chosen) return generateSyntheticValue(part, origin, rootSecret, salt, field.options);
      fromPersona.push(part);
      return chosen;
    }),
  );
  return { value: join(parts, values), fromPersona };
}
