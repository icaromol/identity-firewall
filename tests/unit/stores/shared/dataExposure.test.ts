import { describe, expect, it } from 'vitest';
import type { PrivacyLedgerEntry, SubmissionEntry } from '../../../../shared/vault-schema';
import {
  countSites,
  filterExposure,
  groupByType,
  shortDay,
  summarizeExposure,
  summaryChips,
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

describe('one card per site', () => {
  const entry = {
    origin: 'https://shop.example',
    at: 1,
    requestedFields: ['firstName', 'lastName', 'email', 'phone'] as const,
    disclosedFields: { firstName: 'synthetic', lastName: 'synthetic', email: 'alias' } as const,
    authorizationMethod: null,
    deniedFields: ['phone'] as const,
  };
  const ledger = [
    {
      ...entry,
      requestedFields: [...entry.requestedFields],
      deniedFields: [...entry.deniedFields],
    },
  ];

  it('lists each type of data once, under how the site got it', () => {
    const [site] = summarizeExposure(ledger, []);
    expect(summaryChips(site?.records ?? [])).toEqual([
      { label: 'Alias', fields: 'e-mail' },
      { label: 'Generated', fields: 'first name, last name' },
      { label: 'Nothing', fields: 'phone' },
    ]);
  });

  it('names the identity a site was given, as made-up data', () => {
    const given: PrivacyLedgerEntry = {
      origin: 'https://shop.example',
      at: 2,
      requestedFields: ['phone'],
      disclosedFields: { phone: 'persona' },
      deniedFields: [],
      personas: { phone: { id: 'p1', name: 'Shopping' } },
      authorizationMethod: null,
    };
    const [site] = summarizeExposure([...ledger, given], []);
    expect(summaryChips(site?.records ?? [])).toEqual([
      { label: 'Alias', fields: 'e-mail' },
      { label: 'ID "Shopping"', fields: 'phone' },
      { label: 'Generated', fields: 'first name, last name' },
    ]);
    expect(site?.records.find((r) => r.type === 'phone')).toMatchObject({
      persona: 'Shopping',
      fake: true,
      real: false,
    });
  });

  it('puts real data first, even when the site also got a fake one', () => {
    const [site] = summarizeExposure(ledger, [
      {
        origin: 'https://shop.example',
        at: 2,
        fields: [{ label: 'Mail', filledByExtension: false, dataType: 'email' }],
      },
    ]);
    expect(summaryChips(site?.records ?? [])[0]).toEqual({ label: 'Real', fields: 'e-mail' });
  });

  it('finds a site by the name of a field it got', () => {
    const sites = summarizeExposure(ledger, []);
    const found = filterExposure(sites, { search: 'phone', type: '', outcome: '' });
    expect(found.map((site) => site.records.map((r) => r.type))).toEqual([['phone']]);
    expect(filterExposure(sites, { search: 'birth', type: '', outcome: '' })).toEqual([]);
  });

  it('dates a card as today, a day, or a day with its year', () => {
    const now = new Date(2026, 11, 27, 12).getTime();
    expect(shortDay(new Date(2026, 11, 27, 1).getTime(), now)).toBe('today');
    expect(shortDay(new Date(2026, 11, 12).getTime(), now)).toBe('12 Dec');
    expect(shortDay(new Date(2025, 11, 12).getTime(), now)).toBe('12 Dec 2025');
  });
});
