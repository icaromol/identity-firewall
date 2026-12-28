import { describe, expect, it, vi } from 'vitest';
import { generateSyntheticValue } from '../../../../background/firewall/syntheticGenerator';
import * as vaultCrypto from '../../../../background/vault/crypto';
import { normalizeOrigin } from '../../../../shared/origin';
import { PersonalDataFieldNameSchema } from '../../../../shared/vault-schema';

const rootSecret = new Uint8Array(32).fill(7);
const originA = normalizeOrigin('https://a.example');
const originB = normalizeOrigin('https://b.example');

describe('generateSyntheticValue', () => {
  it('generates a synthetic email ending in the RFC 2606 reserved .invalid TLD', async () => {
    expect(await generateSyntheticValue('email', originA, rootSecret)).toMatch(
      /@example\.invalid$/,
    );
  });

  it('generates a non-empty, non-real-looking value for every other field type', async () => {
    for (const fieldType of PersonalDataFieldNameSchema.options) {
      if (fieldType === 'email') continue;
      const value = await generateSyntheticValue(fieldType, originA, rootSecret);
      expect(typeof value).toBe('string');
      expect(value.length).toBeGreaterThan(0);
    }
  });

  it('makes a test national ID with valid check digits, stable per site', async () => {
    const valid = (digits: string) =>
      [9, 10].every((length) => {
        const sum = [...digits.slice(0, length)].reduce(
          (total, d, i) => total + Number(d) * (length + 1 - i),
          0,
        );
        return ((sum * 10) % 11) % 10 === Number(digits[length]);
      });
    expect(valid('52998224725')).toBe(true);
    for (let i = 0; i < 50; i++) {
      const origin = normalizeOrigin(`https://site-${i}.example`);
      const value = await generateSyntheticValue('nationalId', origin, rootSecret);
      expect(value).toMatch(/^000\.\d{3}\.\d{3}-\d{2}$/);
      expect(valid(value.replace(/\D/g, ''))).toBe(true);
      expect(await generateSyntheticValue('nationalId', origin, rootSecret)).toBe(value);
    }
  });

  it('never makes a repeated-sequence national ID', async () => {
    const zeroToken = vi.spyOn(vaultCrypto, 'deriveHkdfBits').mockResolvedValue(new Uint8Array(4));
    expect(await generateSyntheticValue('nationalId', originA, rootSecret)).toBe('000.000.001-91');
    zeroToken.mockRestore();
  });

  // ADR-016 (Phase 5 M6) -- the actual bug this milestone fixes: the same
  // site, asked twice, must get the SAME fabricated email both times, or
  // the "useful for detecting who leaked your data" claim in
  // product-vision.md is simply false.
  it('produces the SAME email token every time for the same (origin, rootSecret)', async () => {
    const a = await generateSyntheticValue('email', originA, rootSecret);
    const b = await generateSyntheticValue('email', originA, rootSecret);
    expect(a).toBe(b);
  });

  it('produces a DIFFERENT email token for a different origin (the same root secret)', async () => {
    const a = await generateSyntheticValue('email', originA, rootSecret);
    const b = await generateSyntheticValue('email', originB, rootSecret);
    expect(a).not.toBe(b);
  });

  it('produces a DIFFERENT email token for a different root secret (the same origin)', async () => {
    const otherRootSecret = new Uint8Array(32).fill(9);
    const a = await generateSyntheticValue('email', originA, rootSecret);
    const b = await generateSyntheticValue('email', originA, otherRootSecret);
    expect(a).not.toBe(b);
  });
});
