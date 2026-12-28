import { describe, expect, it } from 'vitest';
import { COUNTRY_SHEETS, generatePersonaValues } from '../../shared/persona/generator';
import { PersonaValuesSchema } from '../../shared/vault-schema';

const DRAWS = 500;
const NOW = new Date('2026-12-28T12:00:00Z');
const sheet = COUNTRY_SHEETS.BR;

function cpfDigit(digits: number[]): number {
  const sum = digits.reduce((total, d, i) => total + d * (digits.length + 1 - i), 0);
  return ((sum * 10) % 11) % 10;
}

describe('the Brazil sheet', () => {
  it('draws a street, postcode, neighbourhood, town and state that belong together', () => {
    for (let i = 0; i < DRAWS; i++) {
      const values = generatePersonaValues('BR', NOW);
      expect(PersonaValuesSchema.safeParse(values).success).toBe(true);
      const place = sheet.places.find((p) => p.postcodes.includes(values.postalCode));
      expect(place).toBeDefined();
      expect(values.street).toBe(place?.street);
      expect(values.neighbourhood).toBe(place?.neighbourhood);
      expect(values.city).toBe(place?.city);
      expect(values.state).toBe(place?.region);
      expect(values.postalCode).toMatch(/^\d{5}-\d{3}$/);
      expect(values.country).toBe('Brazil');
    }
  });

  it('uses Brazilian names and the usual number and company', () => {
    for (let i = 0; i < DRAWS; i++) {
      const values = generatePersonaValues('BR', NOW);
      expect([...sheet.names.female, ...sheet.names.male]).toContain(values.firstName);
      expect(sheet.names.last).toContain(values.lastName);
      expect(Number(values.number)).toBeGreaterThanOrEqual(1);
      expect(Number(values.number)).toBeLessThanOrEqual(sheet.maxHouseNumber);
      expect(values.company).toMatch(/^\S+ (Ltda|S\.A\.|ME|Consultoria)$/);
      expect(values.birthDate >= '1951-12-28' && values.birthDate <= '2008-12-28').toBe(true);
      expect(values.email).toMatch(/^[a-z]+\.[a-z]+\.[0-9a-f]{10}@example\.com$/);
    }
  });

  it('gives a mobile number in the national format with the area code of the town', () => {
    for (let i = 0; i < DRAWS; i++) {
      const values = generatePersonaValues('BR');
      const place = sheet.places.find((p) => p.postcodes.includes(values.postalCode));
      expect(values.phone).toMatch(/^\(\d{2}\) 9\d{4}-\d{4}$/);
      expect(values.phone.startsWith(`(${place?.areaCode}) `)).toBe(true);
    }
  });

  it('says that its phone numbers are not reserved for fiction', () => {
    expect(sheet.phone.reserved).toBe(false);
    expect(sheet.phone.source).not.toBe('');
  });

  it('gives a CPF that passes the check digits', () => {
    for (let i = 0; i < DRAWS; i++) {
      const { nationalId } = generatePersonaValues('BR');
      expect(nationalId).toMatch(/^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
      const digits = [...(nationalId ?? '')].filter((c) => /\d/.test(c)).map(Number);
      expect(new Set(digits).size).toBeGreaterThan(1);
      expect(digits[9]).toBe(cpfDigit(digits.slice(0, 9)));
      expect(digits[10]).toBe(cpfDigit(digits.slice(0, 10)));
    }
  });

  it('gives the other countries no CPF or neighbourhood', () => {
    for (const country of ['DE', 'US', 'GB', 'FR'] as const) {
      const values = generatePersonaValues(country);
      expect(values.nationalId).toBeUndefined();
      expect(values.neighbourhood).toBeUndefined();
    }
  });
});
