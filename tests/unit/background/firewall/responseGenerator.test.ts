import { describe, expect, it } from 'vitest';
import {
  generatePersonaValue,
  generateResponseValue,
} from '../../../../background/firewall/responseGenerator';
import { normalizeOrigin } from '../../../../shared/origin';
import { BRAZIL_STATE_NAMES, brazil } from '../../../../shared/persona/br';
import { generatePersonaValues } from '../../../../shared/persona/generator';
import type { Persona, PersonaCountry, PersonalData } from '../../../../shared/vault-schema';

const personalData: PersonalData = {
  firstName: 'Ícaro',
  email: 'icaro@example.com',
};
const origin = normalizeOrigin('https://example.com');
const rootSecret = new Uint8Array(32).fill(7);

describe('generateResponseValue', () => {
  it('returns the real value for a field PersonalData has', async () => {
    expect(
      await generateResponseValue(
        { fieldType: 'firstName' },
        'real',
        personalData,
        origin,
        rootSecret,
      ),
    ).toBe('Ícaro');
  });

  it('returns null for real when PersonalData has no value for that field', async () => {
    expect(
      await generateResponseValue({ fieldType: 'phone' }, 'real', personalData, origin, rootSecret),
    ).toBeNull();
  });

  it('returns a generated value for synthetic', async () => {
    const value = await generateResponseValue(
      { fieldType: 'firstName' },
      'synthetic',
      personalData,
      origin,
      rootSecret,
    );
    expect(value).toMatch(/^\S+$/);
    expect(value).not.toBe('Ícaro');
  });

  it('returns null for deny', async () => {
    expect(
      await generateResponseValue(
        { fieldType: 'firstName' },
        'deny',
        personalData,
        origin,
        rootSecret,
      ),
    ).toBeNull();
  });

  it('throws for alias -- not implemented until Phase 9', async () => {
    await expect(
      generateResponseValue({ fieldType: 'email' }, 'alias', personalData, origin, rootSecret),
    ).rejects.toThrow();
  });
});

const persona = (country: PersonaCountry, state?: string): Persona => {
  const values = generatePersonaValues(country);
  return {
    id: 'p',
    name: 'Test',
    country,
    values: state ? { ...values, state } : values,
    createdAt: 0,
  };
};

const fill = (
  fieldType: 'country' | 'state',
  options: { value: string; label: string }[],
  who: Persona,
) => generatePersonaValue({ fieldType, options }, who, origin, rootSecret, new Uint8Array(16));

const COUNTRIES: PersonaCountry[] = ['DE', 'US', 'GB', 'FR', 'BR'];
const ENGLISH = ['Germany', 'United States', 'United Kingdom', 'France', 'Brazil'];
const PORTUGUESE = ['Alemanha', 'Estados Unidos', 'Reino Unido', 'França', 'Brasil'];

describe('generatePersonaValue in a dropdown', () => {
  describe.each([
    ['English', ENGLISH],
    ['Portuguese', PORTUGUESE],
  ])('a country list in %s', (_language, labels) => {
    it.each(COUNTRIES)('takes the option of a %s identity', async (country) => {
      const at = COUNTRIES.indexOf(country);
      // Numbered values: only the label can name the country.
      const byName = labels.map((label, i) => ({ value: String(i), label }));
      expect(await fill('country', byName, persona(country))).toEqual({
        value: String(at),
        fromPersona: ['country'],
      });
      const byCode = COUNTRIES.map((code) => ({ value: code, label: '-' }));
      expect((await fill('country', byCode, persona(country))).value).toBe(country);
    });
  });

  it.each([
    ['GB', 'UK'],
    ['US', 'USA'],
  ] as const)('knows %s as %s', async (country, code) => {
    const options = ['AA', code, 'ZZ'].map((value) => ({ value, label: value }));
    expect((await fill('country', options, persona(country))).value).toBe(code);
  });

  it('generates a value when the list does not offer the country', async () => {
    const options = [
      { value: 'CL', label: 'Chile' },
      { value: 'PT', label: 'Portugal' },
    ];
    const result = await fill('country', options, persona('DE'));
    expect(['CL', 'PT']).toContain(result.value);
    expect(result.fromPersona).toEqual([]);
  });

  const regions = [...new Set(brazil.places.map((place) => place.region))];

  it.each(regions)('takes the Brazilian state %s by initials or by name', async (region) => {
    const byName = regions.map((r, i) => ({
      value: String(i),
      label: BRAZIL_STATE_NAMES[r] ?? '',
    }));
    expect(await fill('state', byName, persona('BR', region))).toEqual({
      value: String(regions.indexOf(region)),
      fromPersona: ['state'],
    });
    const byCode = regions.map((r) => ({ value: r, label: r }));
    expect((await fill('state', byCode, persona('BR', region))).value).toBe(region);
  });
});
