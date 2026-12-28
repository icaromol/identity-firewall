import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { type PlannedFill, relayAutofill } from '../../../../background/policy/relayAutofill';
import { normalizeOrigin } from '../../../../shared/origin';

describe('relayAutofill identities', () => {
  const fromIdentity: PlannedFill = {
    key: 'a',
    fieldTypes: ['firstName'],
    responseType: 'persona',
    value: 'Ada',
    persona: { id: 'p1', name: 'Shopping', parts: ['firstName'] },
  };

  it.each<[string, PlannedFill]>([
    [
      'a generated fill',
      { key: 'b', fieldTypes: ['firstName'], responseType: 'synthetic', value: 'x' },
    ],
    [
      'a part the identity has not got',
      { ...fromIdentity, key: 'b', persona: { id: 'p1', name: 'Shopping', parts: [] } },
    ],
  ])('drops the identity name when the same field type then gets %s', async (_name, later) => {
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async () => ['a', 'b']);

    const result = await relayAutofill(
      7,
      0,
      [fromIdentity, later],
      true,
      normalizeOrigin('https://example.com'),
    );

    expect(result.disclosedFields.firstName).toBe('synthetic');
    expect(result.personas).toEqual({});
  });
});
