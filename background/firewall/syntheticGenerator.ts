// Generates the Synthetic ("plausible but fabricated") values
// data-model.md/privacy-model.md define.

import type { SelectOption } from '../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../shared/origin';
import type { PersonalDataFieldName } from '../../shared/vault-schema';
import { deriveHkdfBits } from '../vault/crypto';
import { getOrCreateFixedAppSalt } from '../vault/salt';

// ADR-016 -- reuses ADR-010's exact HKDF-per-origin derivation pattern
// (background/identity/derive.ts's deriveServiceIdentityKeypair), for a
// different purpose: a stable per-(origin, fieldType) token instead of a
// keypair seed. `synthetic:` and the field type are folded into `info`
// alongside the origin (Service Identity derivation's own `info` is the
// origin alone) so this can never derive the same bytes as a Service
// Identity's seed for the same site -- domain separation between two
// different purposes sharing one root secret.
//
// 32 bits (4 bytes -> 8 hex characters) -- matches randomToken()'s own
// output length exactly (crypto.randomUUID()'s first 8 characters, always
// hex digits since a UUID's first hyphen falls at index 8), so switching
// the source doesn't change the shape of what a real site actually sees.
async function deriveSyntheticToken(
  rootSecret: Uint8Array,
  origin: CanonicalOrigin,
  fieldType: PersonalDataFieldName,
  salt?: Uint8Array,
): Promise<string> {
  const fixedAppSalt = salt ?? (await getOrCreateFixedAppSalt());
  const infoBytes = new TextEncoder().encode(`synthetic:${normalizeOrigin(origin)}:${fieldType}`);
  const bits = await deriveHkdfBits(rootSecret, fixedAppSalt, infoBytes, 32);
  return Array.from(bits, (b) => b.toString(16).padStart(2, '0')).join('');
}

const FIRST_NAMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Daniel',
  'Elisa',
  'Felipe',
  'Gabriela',
  'Henrique',
  'Isabela',
  'João',
  'Karen',
  'Lucas',
  'Marina',
  'Nicolas',
  'Olívia',
  'Pedro',
];
const LAST_NAMES = [
  'Almeida',
  'Barbosa',
  'Carvalho',
  'Dias',
  'Ferreira',
  'Gomes',
  'Lima',
  'Martins',
  'Nunes',
  'Oliveira',
  'Pereira',
  'Ribeiro',
  'Santos',
  'Silva',
  'Teixeira',
  'Vieira',
];
const GENDERS = ['Male', 'Female'];
const STREETS = [
  'Rua das Flores',
  'Rua Exemplo',
  'Avenida Central',
  'Rua do Comércio',
  'Rua da Paz',
  'Avenida Brasil',
];
const CITIES = ['São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Curitiba', 'Porto Alegre'];
const STATES = ['SP', 'RJ', 'MG', 'PR', 'RS', 'BA', 'SC', 'PE'];
const COUNTRIES = ['Brazil', 'Portugal', 'Canada', 'Chile', 'Spain', 'Argentina'];
const COMPANIES = ['Exemplo', 'Horizonte', 'Aurora', 'Vale Verde', 'Nova Era', 'Central'];
const JOB_TITLES = ['Analyst', 'Engineer', 'Designer', 'Manager', 'Consultant', 'Assistant'];

const pick = <T>(list: T[], n: number): T => list[n % list.length] as T;
const digits = (n: number, length: number) => String(n % 10 ** length).padStart(length, '0');
const two = (n: number) => String(n).padStart(2, '0');

const cpfDigit = (base: string) =>
  (([...base].reduce((sum, d, i) => sum + Number(d) * (base.length + 1 - i), 0) * 10) % 11) % 10;

// Test CPF with correct check digits, so it passes validation: it may match a
// real person's number (ADR-032). The 000 prefix leaves one repeated sequence,
// all zeros, which validators reject.
const testNationalId = (n: number) => {
  const tail = digits(n, 6);
  const base = `000${tail === '000000' ? '000001' : tail}`;
  const first = cpfDigit(base);
  const second = cpfDigit(`${base}${first}`);
  return `000.${base.slice(3, 6)}.${base.slice(6)}-${first}${second}`;
};

// Each generator gets 32 bits that are stable for this (site, field).
const GENERATORS: Record<Exclude<PersonalDataFieldName, 'email'>, (n: number) => string> = {
  firstName: (n) => pick(FIRST_NAMES, n),
  lastName: (n) => pick(LAST_NAMES, n),
  nationalId: testNationalId,
  birthDate: (n) =>
    `${1960 + (n % 41)}-${two(1 + (Math.floor(n / 41) % 12))}-${two(1 + (Math.floor(n / 492) % 28))}`,
  gender: (n) => pick(GENDERS, n),
  phone: (n) => `+55 11 9${digits(n, 4)}-${digits(Math.floor(n / 10_000), 4)}`,
  // .invalid is reserved too: a Synthetic site can never point at a real one.
  website: (n) => `https://site-${n.toString(16)}.example.invalid`,
  street: (n) => pick(STREETS, n),
  number: (n) => String(1 + (n % 999)),
  complement: (n) => `Apt ${1 + (n % 200)}`,
  city: (n) => pick(CITIES, n),
  state: (n) => pick(STATES, n),
  postalCode: (n) => `${digits(n, 5)}-${digits(Math.floor(n / 100_000), 3)}`,
  country: (n) => pick(COUNTRIES, n),
  company: (n) => `${pick(COMPANIES, n)} Ltda`,
  jobTitle: (n) => pick(JOB_TITLES, n),
};

// A <select> only takes one of its own options: the site's token picks which.
export async function generateSyntheticValue(
  fieldType: PersonalDataFieldName,
  origin: CanonicalOrigin,
  rootSecret: Uint8Array,
  salt?: Uint8Array,
  options?: SelectOption[],
): Promise<string> {
  const token = await deriveSyntheticToken(rootSecret, origin, fieldType, salt);
  if (fieldType === 'email') {
    // .invalid is the RFC 2606 reserved TLD -- guaranteed
    // non-deliverable, so a Synthetic email can never accidentally
    // route to a real domain.
    return `synthetic.${token}@example.invalid`;
  }
  const n = Number.parseInt(token, 16);
  if (options && options.length > 0) {
    // Code-unit order: the pick survives a page or a locale reordering them.
    const sorted = [...options].sort(
      (a, b) => Number(a.value > b.value) - Number(a.value < b.value),
    );
    return pick(sorted, n).value;
  }
  return GENERATORS[fieldType](n);
}
