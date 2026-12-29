import { describe, expect, it } from 'vitest';
import { COUNTRY_SHEETS, generatePersonaValues } from '../../shared/persona/generator';
import { PersonaCountrySchema, PersonaValuesSchema } from '../../shared/vault-schema';

const DRAWS = 500;
const NOW = new Date('2026-12-28T12:00:00Z');

const FORMATS = {
  US: {
    country: 'United States',
    postcode: /^\d{5}$/,
    phone: /^\+1 \d{3} 555 01\d{2}$/,
    company: /^\S+ (LLC|Inc\.|& Co\.|Group)$/,
  },
  GB: {
    country: 'United Kingdom',
    postcode: /^[A-Z]{1,2}\d{1,2} \d[ABD-HJLNP-UW-Z]{2}$/,
    phone: /^\+44 7700 900\d{3}$/,
    company: /^\S+ (Ltd|& Co|Consulting Ltd|Group)$/,
  },
  FR: {
    country: 'France',
    postcode: /^\d{5}$/,
    phone: /^\+33 6 39 98 \d{2} \d{2}$/,
    company: /^\S+ (SARL|SAS|& Associés|Conseil)$/,
  },
} as const;

describe('the United States, United Kingdom and France sheets', () => {
  it('lists the three countries next to Germany', () => {
    expect(PersonaCountrySchema.options).toEqual(['DE', 'US', 'GB', 'FR', 'BR']);
    expect(Object.keys(COUNTRY_SHEETS).sort()).toEqual(['BR', 'DE', 'FR', 'GB', 'US']);
  });

  for (const [code, format] of Object.entries(FORMATS)) {
    const country = code as keyof typeof FORMATS;
    const sheet = COUNTRY_SHEETS[country];

    describe(format.country, () => {
      it('draws every value from the sheet, with a postcode of the town', () => {
        for (let i = 0; i < DRAWS; i++) {
          const values = generatePersonaValues(country, NOW);
          expect(PersonaValuesSchema.safeParse(values).success).toBe(true);
          expect([...sheet.names.female, ...sheet.names.male]).toContain(values.firstName);
          expect(sheet.names.last).toContain(values.lastName);
          expect(sheet.streets).toContain(values.street);
          expect(Number(values.number)).toBeGreaterThanOrEqual(1);
          expect(Number(values.number)).toBeLessThanOrEqual(sheet.maxHouseNumber);
          const place = sheet.places.find(
            (p) => p.city === values.city && p.region === values.state,
          );
          expect(place?.postcodes).toContain(values.postalCode);
          expect(values.country).toBe(format.country);
          expect(values.company).toMatch(format.company);
          expect(values.birthDate >= '1951-12-28' && values.birthDate <= '2008-12-28').toBe(true);
        }
      });

      it('gives a postcode in the format of the country', () => {
        for (const place of sheet.places) {
          for (const postcode of place.postcodes) expect(postcode).toMatch(format.postcode);
        }
        for (let i = 0; i < DRAWS; i++) {
          expect(generatePersonaValues(country).postalCode).toMatch(format.postcode);
        }
      });

      it('only uses the phone numbers reserved for fiction', () => {
        expect(sheet.phone.reserved).toBe(true);
        expect(sheet.phone.source).not.toBe('');
        for (let i = 0; i < DRAWS; i++) {
          expect(generatePersonaValues(country).phone).toMatch(format.phone);
        }
      });

      it('keeps the e-mail on example.com, in plain letters', () => {
        for (let i = 0; i < DRAWS; i++) {
          expect(generatePersonaValues(country).email).toMatch(
            /^[a-z]+\.[a-z]+\.[0-9a-f]{10}@example\.com$/,
          );
        }
      });
    });
  }

  it('gives a US number the area code of its town', () => {
    const sheet = COUNTRY_SHEETS.US;
    for (let i = 0; i < DRAWS; i++) {
      const values = generatePersonaValues('US');
      const place = sheet.places.find((p) => p.city === values.city && p.region === values.state);
      expect(values.phone.startsWith(`+1 ${place?.areaCode} 555 01`)).toBe(true);
    }
  });
});
