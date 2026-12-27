import { describe, expect, it } from 'vitest';
import type { PrivacyLedgerEntry, SubmissionEntry } from '../../../../shared/vault-schema';
import {
  countSites,
  filterExposure,
  groupByType,
  summarizeExposure,
} from '../../../../stores/shared/dataExposure';

const ledger = (
  origin: string,
  at: number,
  disclosedFields: PrivacyLedgerEntry['disclosedFields'],
  deniedFields: PrivacyLedgerEntry['deniedFields'] = [],
): PrivacyLedgerEntry => ({
  origin,
  at,
  requestedFields: [],
  disclosedFields,
  deniedFields,
  authorizationMethod: null,
});

const sent = (
  origin: string,
  at: number,
  filledByExtension: boolean,
  dataType?: 'email' | 'phone' | null,
): SubmissionEntry => ({
  origin,
  at,
  fields: [{ label: 'x', filledByExtension, ...(dataType === undefined ? {} : { dataType }) }],
});

const record = (sites: ReturnType<typeof summarizeExposure>, origin: string) =>
  sites.find((s) => s.origin === origin)?.records[0];

describe('summarizeExposure', () => {
  it('keeps real once given, whatever the later answer', () => {
    const sites = summarizeExposure(
      [ledger('https://a', 1, { email: 'real' }), ledger('https://a', 5, {}, ['email'])],
      [],
    );
    expect(record(sites, 'https://a')).toMatchObject({
      answers: ['real', 'deny'],
      real: true,
      denied: false,
      first: 1,
      last: 5,
    });
  });

  it('counts a typed field as real, and a filled one by its answer', () => {
    const sites = summarizeExposure(
      [ledger('https://fake', 1, { email: 'synthetic' }), ledger('https://no', 1, {}, ['phone'])],
      [
        sent('https://fake', 2, true, 'email'),
        sent('https://typed', 3, false, 'phone'),
        sent('https://login', 4, true, 'email'),
      ],
    );
    expect(record(sites, 'https://fake')).toMatchObject({ real: false, fake: true, filled: true });
    expect(record(sites, 'https://typed')).toMatchObject({ real: true, typed: true });
    expect(record(sites, 'https://login')).toMatchObject({ real: true, typed: false });
    expect(record(sites, 'https://no')).toMatchObject({ denied: true, real: false });
    expect([
      countSites(sites, 'real'),
      countSites(sites, 'fake'),
      countSites(sites, 'denied'),
    ]).toEqual([2, 1, 1]);
  });

  it('shows old history as unknown and leaves out what is not personal data', () => {
    const sites = summarizeExposure(
      [],
      [sent('https://old', 1, false), sent('https://other', 1, false, null)],
    );
    expect(sites.map((s) => s.origin)).toEqual(['https://old']);
    expect(record(sites, 'https://old')).toMatchObject({ type: 'unknown', real: false });
  });

  it('filters by site, type and kind, and groups by type', () => {
    const sites = summarizeExposure(
      [ledger('https://a.example', 1, { email: 'real', phone: 'synthetic' })],
      [sent('https://b.example', 2, false, 'email')],
    );
    const only = filterExposure(sites, { search: 'A.EXA', type: '', outcome: 'fake' });
    expect(only.map((s) => [s.origin, s.records.map((r) => r.type)])).toEqual([
      ['https://a.example', ['phone']],
    ]);
    expect(filterExposure(sites, { search: '', type: 'phone', outcome: 'real' })).toEqual([]);
    expect(groupByType(sites).map((g) => [g.type, g.sites.map((s) => s.origin)])).toEqual([
      ['email', ['https://b.example', 'https://a.example']],
      ['phone', ['https://a.example']],
    ]);
  });
});
