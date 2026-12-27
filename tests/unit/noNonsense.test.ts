import { describe, expect, it } from 'vitest';
import { availableResponses } from '../../background/firewall/responseAvailability';
import * as syntheticGenerator from '../../background/firewall/syntheticGenerator';
import { PolicyActionSchema, ResponseTypeSchema } from '../../shared/vault-schema';

describe('the nonsense response type is gone', () => {
  it('is rejected as a response type and as a policy action', () => {
    expect(ResponseTypeSchema.safeParse('nonsense').success).toBe(false);
    expect(PolicyActionSchema.safeParse('nonsense').success).toBe(false);
  });

  it('is never offered for any field', () => {
    for (const fieldType of [
      'name',
      'email',
      'phone',
      'address',
      'birthDate',
      'nationalId',
    ] as const) {
      expect(availableResponses(fieldType, true)).not.toContain('nonsense');
    }
  });

  it('has no generator', () => {
    expect(syntheticGenerator).not.toHaveProperty('generateNonsenseValue');
  });
});
