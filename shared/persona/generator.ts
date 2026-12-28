// Makes up the values of an identity (persona) from a country sheet. Adapted from
// Aliasfill's generator.js (MIT). crypto.getRandomValues is the only randomness,
// as in shared/passwordGenerator.ts. The e-mail is on example.com, a domain
// reserved for examples (RFC 2606), so it never reaches anyone's inbox.

import type { PersonaCountry, PersonaValues } from '../vault-schema';
import { brazil } from './br';
import { germany } from './de';
import { france } from './fr';
import { unitedKingdom } from './gb';
import type { CountrySheet, Rand } from './sheet';
import { unitedStates } from './us';

export const COUNTRY_SHEETS: Record<PersonaCountry, CountrySheet> = {
  DE: germany,
  US: unitedStates,
  GB: unitedKingdom,
  FR: france,
  BR: brazil,
};

const RANGE = 0x1_0000_0000;
const DAY_MS = 86_400_000;

function integer(max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > RANGE) {
    throw new RangeError(`integer: ${max} is not a count from 1 to 2^32`);
  }
  // Rejection sampling: values past the last whole multiple of max are drawn again,
  // so every result is equally likely.
  const limit = RANGE - (RANGE % max);
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0] ?? RANGE;
  } while (value >= limit);
  return value % max;
}

function pick<T>(items: readonly T[]): T {
  const item = items[integer(items.length)];
  if (item === undefined) throw new RangeError('pick: an empty list');
  return item;
}

export const rand: Rand = {
  integer,
  pick,
  digits: (count) => Array.from({ length: count }, () => integer(10)).join(''),
};

/** Letters and digits only, for an e-mail address. */
const ascii = (text: string) =>
  text
    .replace(/ı/g, 'i')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** An ISO date of someone between 18 and 75 years old. */
function birthDate(now: Date): string {
  const month = now.getUTCMonth();
  const yearsAgo = (years: number) => {
    const year = now.getUTCFullYear() - years;
    // 29 February in a year without one is the 28th, not 1 March.
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay));
  };
  const first = yearsAgo(75);
  const days = Math.floor((yearsAgo(18) - first) / DAY_MS) + 1;
  return new Date(first + integer(days) * DAY_MS).toISOString().slice(0, 10);
}

export function generatePersonaValues(country: PersonaCountry, now = new Date()): PersonaValues {
  const sheet = COUNTRY_SHEETS[country];
  const firstName = pick(sheet.names[pick(['female', 'male'] as const)]);
  const lastName = pick(sheet.names.last);
  const place = pick(sheet.places);
  const token = Array.from(crypto.getRandomValues(new Uint8Array(5)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return {
    firstName,
    lastName,
    birthDate: birthDate(now),
    email: `${ascii(firstName)}.${ascii(lastName)}.${token}@example.com`,
    phone: sheet.phone.generate(rand, place),
    street: place.street ?? pick(sheet.streets),
    number: String(integer(sheet.maxHouseNumber) + 1),
    city: place.city,
    state: place.region,
    postalCode: pick(place.postcodes),
    country: sheet.country,
    company: `${pick(sheet.names.last)} ${pick(sheet.companySuffixes)}`,
    ...(place.neighbourhood && { neighbourhood: place.neighbourhood }),
    ...(sheet.nationalId && { nationalId: sheet.nationalId(rand) }),
  };
}
