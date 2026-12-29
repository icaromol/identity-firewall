import { describe, expect, it } from 'vitest';
import { availableResponses } from '../../../../background/firewall/responseAvailability';

describe('availableResponses', () => {
  it('offers a fake value and an identity for nationalId, like any other profile field, and no alias', () => {
    expect(availableResponses('nationalId', true)).toEqual([
      'real',
      'synthetic',
      'persona',
      'deny',
    ]);
  });

  it('offers Real/Synthetic/Identity/Deny for sensitive fields (first name, phone, street, birthDate)', () => {
    for (const fieldType of ['firstName', 'phone', 'street', 'birthDate'] as const) {
      expect(availableResponses(fieldType, true)).toEqual(['real', 'synthetic', 'persona', 'deny']);
    }
  });

  it('offers Alias for email, connected to a provider or not', () => {
    expect(availableResponses('email', true)).toEqual([
      'real',
      'alias',
      'synthetic',
      'persona',
      'deny',
    ]);
  });

  it('never offers Alias for a non-email field, even with a provider configured', () => {
    expect(availableResponses('phone', true)).not.toContain('alias');
  });

  it('offers an identity for every field, a field it has not got included', () => {
    for (const fieldType of ['gender', 'website', 'complement', 'jobTitle'] as const) {
      expect(availableResponses(fieldType, false)).toContain('persona');
    }
  });

  it('omits Real when there is no real value to disclose', () => {
    expect(availableResponses('firstName', false)).toEqual(['synthetic', 'persona', 'deny']);
    expect(availableResponses('nationalId', false)).toEqual(['synthetic', 'persona', 'deny']);
  });
});
