// Phase 3's Field Classifier -- maps a Phase 1 DetectedField's raw
// structural attributes onto one of the profile's PersonalDataSchema
// fields, or null when nothing matches. See
// docs/plans/phase-3-identity-firewall.md's "Key design decisions" for
// why the heuristic is scoped the way it is (type, autocomplete, then
// name/id and finally the visible label, English+Portuguese synonyms).
//
// A field this can't confidently classify is never filled, blocked or asked
// about, since there is no vault data model for it and mis-blocking an
// arbitrary comment/message field would break ordinary site functionality.
// A required one is only listed in the popup, to be filled by hand.

import type {
  ClassifiedField,
  ClassifiedForm,
  DetectedField,
  DetectedForm,
} from '../../shared/messages';
import type { CustomField, PersonalDataFieldName } from '../../shared/vault-schema';
import { PERSONAL_DATA_FIELD_SENSITIVITY } from '../../shared/vault-schema';

export type { ClassifiedField, ClassifiedForm };

interface Match {
  fieldType: PersonalDataFieldName;
  // Set when one field holds several profile fields at once; fieldType is its first.
  parts?: PersonalDataFieldName[];
}

const FULL_NAME: PersonalDataFieldName[] = ['firstName', 'lastName'];
const STREET_LINE: PersonalDataFieldName[] = ['street', 'number', 'complement'];
const FULL_ADDRESS: PersonalDataFieldName[] = [
  'street',
  'number',
  'complement',
  'city',
  'state',
  'postalCode',
  'country',
];

const single = (fieldType: PersonalDataFieldName): Match => ({ fieldType });
const joined = (parts: PersonalDataFieldName[]): Match => ({
  fieldType: parts[0] as PersonalDataFieldName,
  parts,
});

// The last word of an autocomplete attribute names the field; the words before
// it ("section-x shipping") only say where it belongs.
const AUTOCOMPLETE: Record<string, Match> = {
  name: joined(FULL_NAME),
  'given-name': single('firstName'),
  'family-name': single('lastName'),
  bday: single('birthDate'),
  sex: single('gender'),
  email: single('email'),
  tel: single('phone'),
  'tel-national': single('phone'),
  'tel-local': single('phone'),
  url: single('website'),
  'street-address': joined(STREET_LINE),
  'address-line1': single('street'),
  'address-line2': single('complement'),
  'address-level2': single('city'),
  'address-level1': single('state'),
  'postal-code': single('postalCode'),
  country: single('country'),
  'country-name': single('country'),
  organization: single('company'),
  'organization-title': single('jobTitle'),
};

interface Rule extends Match {
  // Each phrase is words that must all appear in the field's tokens. The
  // tokenizer splits on any non-alphanumeric character, so a hyphenated
  // synonym has to be written as its words ("e-mail" is not a token).
  phrases: string[];
  blockers?: string[];
  // A blocker that depends on word order, matched against the normalized words.
  except?: RegExp;
}

// First match wins, so the specific comes before the general: "company_name"
// is a company, not a name, and "street_number" a number, not a street.
const RULES: Rule[] = [
  { fieldType: 'email', phrases: ['email', 'mail', 'emailaddress'] },
  {
    fieldType: 'phone',
    phrases: ['phone', 'tel', 'telephone', 'telefone', 'celular', 'mobile', 'whatsapp', 'fone'],
    blockers: ['app', 'aplicativo'],
  },
  { fieldType: 'nationalId', phrases: ['cpf', 'documento', 'nationalid', 'national id', 'ssn'] },
  {
    fieldType: 'birthDate',
    phrases: ['birthdate', 'birthday', 'bday', 'birth date', 'date of birth', 'nascimento', 'dob'],
  },
  { fieldType: 'gender', phrases: ['gender', 'sex', 'sexo', 'genero'] },
  {
    fieldType: 'website',
    phrases: ['website', 'webpage', 'homepage', 'site'],
    // A question about this site asks for something else than the user's own.
    blockers: ['hear', 'conheceu', 'this', 'our', 'este', 'esse', 'nosso'],
  },
  { ...joined(STREET_LINE), phrases: ['streetaddress', 'street address'] },
  {
    fieldType: 'complement',
    phrases: [
      'complement',
      'complemento',
      'addressline2',
      'address line 2',
      'address2',
      'apartment',
      'apto',
      'suite',
    ],
  },
  {
    fieldType: 'number',
    phrases: ['housenumber', 'house number', 'streetnumber', 'street number', 'numero', 'nro'],
    blockers: ['card', 'cartao', 'credit', 'cvv', 'conta', 'account', 'pedido', 'order'],
    // "Número de funcionários" counts something; "Número da casa" is an address.
    except: /\bnumero d[aeo]s? (?!casa|rua|residencia|endereco|imovel|predio)/,
  },
  {
    fieldType: 'street',
    phrases: ['street', 'rua', 'logradouro', 'addressline1', 'address line 1', 'address1'],
  },
  {
    fieldType: 'postalCode',
    phrases: ['zip', 'zipcode', 'postal', 'postcode', 'postalcode', 'cep'],
  },
  { fieldType: 'city', phrases: ['city', 'cidade', 'town', 'municipio'] },
  {
    fieldType: 'state',
    phrases: ['state', 'estado', 'province', 'provincia', 'uf'],
    blockers: ['civil'],
    except: /\bstate (your|the|why|how|what)\b/,
  },
  { fieldType: 'country', phrases: ['country', 'pais'] },
  { ...joined(FULL_ADDRESS), phrases: ['address', 'endereco'], blockers: ['ip', 'mac'] },
  {
    fieldType: 'company',
    phrases: ['company', 'empresa', 'organization', 'organisation', 'employer', 'organizacao'],
  },
  {
    fieldType: 'jobTitle',
    phrases: ['jobtitle', 'job title', 'cargo', 'occupation', 'profissao'],
  },
  {
    fieldType: 'lastName',
    phrases: [
      'lastname',
      'last name',
      'familyname',
      'family name',
      'surname',
      'sobrenome',
      'ultimo nome',
    ],
  },
  {
    fieldType: 'firstName',
    phrases: [
      'firstname',
      'first name',
      'givenname',
      'given name',
      'primeironome',
      'primeiro nome',
    ],
  },
  {
    ...joined(FULL_NAME),
    phrases: ['name', 'nome', 'fullname', 'full name'],
    // A business is not the user, whatever it is called: "Business name" is
    // not a person's name, and "business" is no company synonym either, or
    // "Where is your business based?" would read as one.
    blockers: [
      'user',
      'username',
      'login',
      'nick',
      'nickname',
      'file',
      'domain',
      'host',
      'business',
      'negocio',
      'brand',
      'marca',
      'fantasia',
      'product',
      'produto',
      'project',
      'projeto',
      'store',
      'loja',
    ],
  },
];

// Strips diacritics (NFD-decompose, drop combining marks) so 'endereço'
// tokenizes identically to 'endereco' -- Portuguese matters here because
// PersonalData's own nationalId field is explicitly a Brazilian identifier
// (CPF), so real-world forms this needs to handle skew Brazilian.
// U+0300-U+036F is the Unicode "Combining Diacritical Marks" block --
// written as explicit code-point arithmetic, not a regex literal, since a
// literal combining character sitting directly in source is visually
// indistinguishable from plain text and easy to mis-copy.
const COMBINING_MARK_RANGE_START = 0x0300;
const COMBINING_MARK_RANGE_END = 0x036f;

// Exported for loginDetector.ts's own identifier-token matching (Phase 5
// M3) -- the same word-boundary-aware tokenization this file already
// relies on for the rules above, reused with a different vocabulary rather
// than reimplemented with a weaker (substring-based) mechanism.
function fold(raw: string): string {
  return Array.from(raw.normalize('NFD'))
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < COMBINING_MARK_RANGE_START || code > COMBINING_MARK_RANGE_END;
    })
    .join('')
    .toLowerCase();
}

export function tokenize(raw: string): Set<string> {
  return new Set(
    fold(raw)
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

/** The words of the user's own text in any script, in order and with repeats. */
export function words(raw: string): string[] {
  return fold(raw)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

export type FieldShape = Pick<ClassifiedField, 'parts' | 'options'> & {
  fieldType: PersonalDataFieldName;
};

// The profile fields one form field holds. A <select> takes a single option,
// so it never takes a joined value.
export function partsOf(field: FieldShape): PersonalDataFieldName[] {
  return field.options || !field.parts ? [field.fieldType] : field.parts;
}

function classifyByAutocomplete(field: DetectedField): Match | null {
  const hints = field.autocomplete?.toLowerCase().split(/\s+/).filter(Boolean);
  const last = hints?.[hints.length - 1];
  return last && Object.hasOwn(AUTOCOMPLETE, last) ? (AUTOCOMPLETE[last] ?? null) : null;
}

// The name, id and autocomplete hint come first; the visible label only names a
// field they leave unrecognised. A blocker in either one rules a phrase out.
function classifyByTokens(field: DetectedField): Match | null {
  const identifiers = tokenize(
    [field.autocomplete, field.name, field.id].filter(Boolean).join(' '),
  );
  const label = tokenize(field.label ?? '');
  const texts = [identifiers, label].map((tokens) => [...tokens].join(' '));
  const usable = RULES.filter(
    (r) =>
      !r.blockers?.some((word) => identifiers.has(word) || label.has(word)) &&
      !texts.some((text) => r.except?.test(text)),
  );
  const named = (tokens: Set<string>) =>
    usable.find((r) =>
      r.phrases.some((phrase) => phrase.split(' ').every((word) => tokens.has(word))),
    );
  const byName = named(identifiers);
  const byLabel = named(label);
  // A bare "numero" does not say which number: a national ID label decides.
  if (byName?.fieldType === 'number' && byLabel?.fieldType === 'nationalId') return byLabel;
  return byName ?? byLabel ?? null;
}

// Input types that can never hold a meaningful PersonalData string value,
// no matter what their name/id happens to contain -- a hidden CSRF token,
// a submit/reset/image button, or a file picker doesn't carry personal
// data just because its id happens to be e.g. "email_hash" or
// "address_proof". Exported and shared with loginDetector.ts's own
// field-count fallback (which independently needs "types that are never a
// meaningful signal" for a related but distinct reason) so the two
// definitions can't drift apart (/code-review finding, Phase 5 M3).
// 'password' is handled as its own, separate case in classifyField below,
// not folded into this set -- loginDetector.ts's field-count heuristic
// DOES want a password field to count as real signal, unlike these.
export const NON_SIGNAL_FIELD_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'file',
]);

export function classifyField(field: DetectedField): ClassifiedField {
  // input[type] is the strongest, least ambiguous signal available where
  // it exists at all -- checked first, ahead of any token matching.
  //
  // password and NON_SIGNAL_FIELD_TYPES are excluded before any token
  // match is even attempted (/code-review finding, Phase 5 M3): without
  // this, e.g. a password field whose name/id happens to contain a
  // PersonalData synonym token (id="reset_password_email") could get
  // assigned a real fieldType and flow straight into the Policy Engine's
  // auto-apply path -- silently auto-filling a real PersonalData value (a
  // genuine email, say) into a <input type="password"> element, or into a
  // hidden field the user never even saw. This is the actual enforcement
  // background/firewall/loginDetector.ts's own header comment refers to.
  // A radio or a checkbox is a choice the user makes: filling it would rewrite
  // the value the site gave that choice.
  let match: Match | null;
  if (
    field.type === 'password' ||
    field.type === 'radio' ||
    field.type === 'checkbox' ||
    (field.type !== null && NON_SIGNAL_FIELD_TYPES.has(field.type))
  ) {
    match = null;
  } else if (field.type === 'email') {
    match = single('email');
  } else if (field.type === 'tel') {
    match = single('phone');
  } else if (field.type === 'url') {
    match = single('website');
  } else {
    match = classifyByAutocomplete(field) ?? classifyByTokens(field);
  }

  const fieldType = match?.fieldType ?? null;
  return {
    ...field,
    fieldType,
    ...(match?.parts && { parts: match.parts }),
    sensitivity: fieldType ? PERSONAL_DATA_FIELD_SENSITIVITY[fieldType] : null,
    // `required` already counts aria-required; a label also marks it with an asterisk.
    apparentlyRequired: field.required || (field.label?.includes('*') ?? false),
  };
}

/** Whether the Firewall answers this field: a profile field or a custom one. */
export const isManaged = (field: ClassifiedField): boolean =>
  field.fieldType !== null || field.customField !== undefined;

type CustomLabel = Pick<CustomField, 'id' | 'label'>;

// A possessive is not a word of its own: "Mother's name" is mother + name.
const customTokens = (text: string) => new Set(words(text.replace(/['’`]s\b/gi, '')));

// The custom field whose label's words all appear in the field's own label, name
// or id. The longest label wins, so "Passport number" beats "Passport".
function matchCustomField(
  field: ClassifiedField,
  customFields: CustomLabel[],
): CustomLabel | undefined {
  if (
    field.type === 'password' ||
    field.type === 'checkbox' ||
    field.type === 'radio' ||
    (field.type !== null && NON_SIGNAL_FIELD_TYPES.has(field.type))
  ) {
    return undefined;
  }
  const sources = [field.label, field.name, field.id]
    .filter((text): text is string => Boolean(text))
    .map(customTokens);
  return customFields
    .map((custom) => ({ custom, words: [...customTokens(custom.label)] }))
    .filter(({ words }) => words.length > 0)
    .sort((a, b) => b.words.length - a.words.length)
    .find(({ words }) => sources.some((tokens) => words.every((word) => tokens.has(word))))?.custom;
}

// A custom field wins over a profile one: "mother_name" is not the user's name.
// Always sensitive, so it is never answered without a click.
export function withCustomFields(
  form: ClassifiedForm,
  customFields: CustomLabel[],
): ClassifiedForm {
  if (customFields.length === 0 && !form.fields.some((field) => field.customField)) return form;
  return {
    ...form,
    fields: form.fields.map((stored) => {
      // An earlier match may be of a field since deleted or renamed: start over.
      let field = stored;
      if (stored.customField) {
        const { customField: _custom, parts: _stale, ...original } = stored;
        field = classifyField(original);
      }
      const custom = matchCustomField(field, customFields);
      if (!custom) return field;
      const { parts: _parts, ...rest } = field;
      return {
        ...rest,
        fieldType: null,
        customField: { id: custom.id, label: custom.label },
        sensitivity: 'sensitive',
      };
    }),
  };
}

export function classifyForm(form: DetectedForm): ClassifiedForm {
  return {
    formIndex: form.formIndex,
    action: form.action,
    method: form.method,
    fields: form.fields.map(classifyField),
  };
}
