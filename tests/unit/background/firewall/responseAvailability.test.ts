import { describe, expect, it } from 'vitest';
import { availableResponses } from '../../../../background/firewall/responseAvailability';

describe('availableResponses', () => {
  it('offers only Real and Deny for nationalId (highly sensitive), never fabricated values', () => {
    expect(availableResponses('nationalId', true)).toEqual(['real', 'deny']);
  });

  it('offers Real/Synthetic/Deny for sensitive fields (first name, phone, street, birthDate)', () => {
    for (const fieldType of ['firstName', 'phone', 'street', 'birthDate'] as const) {
      expect(availableResponses(fieldType, true)).toEqual(['real', 'synthetic', 'deny']);
    }
  });

  it('offers Alias for email, connected to a provider or not', () => {
    expect(availableResponses('email', true)).toEqual(['real', 'synthetic', 'deny', 'alias']);
  });

  it('never offers Alias for a non-email field, even with a provider configured', () => {
    expect(availableResponses('phone', true)).not.toContain('alias');
  });

  it('omits Real when there is no real value to disclose', () => {
    expect(availableResponses('firstName', false)).toEqual(['synthetic', 'deny']);
    expect(availableResponses('nationalId', false)).toEqual(['deny']);
  });
});
