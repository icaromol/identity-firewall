import { describe, expect, it } from 'vitest';
import type { PrivacyLedgerEntry } from '../../../../shared/vault-schema';
import { summarizeLedgerEntries } from '../../../../stores/shared/ledgerSummary';

describe('summarizeLedgerEntries', () => {
  it('returns empty results and a null lastAccess for no entries', () => {
    expect(summarizeLedgerEntries([])).toEqual({
      disclosed: new Map(),
      denied: new Set(),
      personas: new Map(),
      lastAccess: null,
    });
  });

  it('keeps the name of the identity a field was last filled from', () => {
    const entry = (at: number, fields: Partial<PrivacyLedgerEntry>): PrivacyLedgerEntry => ({
      origin: 'https://example.com',
      at,
      requestedFields: ['firstName'],
      disclosedFields: {},
      deniedFields: [],
      authorizationMethod: null,
      ...fields,
    });
    const given = entry(1000, {
      disclosedFields: { firstName: 'persona' },
      personas: { firstName: { id: 'p1', name: 'Shopping' } },
    });
    expect(summarizeLedgerEntries([given]).personas.get('firstName')).toBe('Shopping');
    const later = entry(2000, { disclosedFields: { firstName: 'synthetic' } });
    expect(summarizeLedgerEntries([given, later]).personas.has('firstName')).toBe(false);
  });

  it('a later denial clears an earlier disclosure of the same field', () => {
    const entries: PrivacyLedgerEntry[] = [
      {
        origin: 'https://example.com',
        at: 1000,
        requestedFields: ['email'],
        disclosedFields: { email: 'real' },
        deniedFields: [],
        authorizationMethod: null,
      },
      {
        origin: 'https://example.com',
        at: 2000,
        requestedFields: ['email'],
        disclosedFields: {},
        deniedFields: ['email'],
        authorizationMethod: null,
      },
    ];

    const result = summarizeLedgerEntries(entries);

    expect(result.disclosed.size).toBe(0);
    expect(result.denied.has('email')).toBe(true);
    expect(result.lastAccess).toBe(2000);
  });

  it('a later disclosure clears an earlier denial of the same field', () => {
    const entries: PrivacyLedgerEntry[] = [
      {
        origin: 'https://example.com',
        at: 1000,
        requestedFields: ['phone'],
        disclosedFields: {},
        deniedFields: ['phone'],
        authorizationMethod: null,
      },
      {
        origin: 'https://example.com',
        at: 2000,
        requestedFields: ['phone'],
        disclosedFields: { phone: 'synthetic' },
        deniedFields: [],
        authorizationMethod: null,
      },
    ];

    const result = summarizeLedgerEntries(entries);

    expect(result.denied.size).toBe(0);
    expect(result.disclosed.get('phone')).toBe('synthetic');
    expect(result.lastAccess).toBe(2000);
  });
});

describe('summarizeLedgerEntries and a stale identity name', () => {
  it('names an identity only for a field answered with ID', () => {
    const result = summarizeLedgerEntries([
      {
        origin: 'https://example.com',
        at: 1000,
        requestedFields: ['firstName'],
        disclosedFields: { firstName: 'synthetic' },
        personas: { firstName: { id: 'p1', name: 'Shopping' } },
        deniedFields: [],
        authorizationMethod: null,
      },
    ]);
    expect(result.personas.size).toBe(0);
  });
});
