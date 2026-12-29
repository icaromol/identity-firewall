// Who has which of the user's data: the Privacy Ledger (what the extension
// answered) joined with the record of submitted fields (what was sent). The
// flags add up over time, unlike ledgerSummary's latest answer: a site that once
// got the real value still has it.

import { answerLabel, RESPONSE_LABELS } from '../../shared/plainLabels';
import type {
  PersonalDataFieldName,
  PrivacyLedgerEntry,
  ResponseType,
  SubmissionEntry,
} from '../../shared/vault-schema';
import { PERSONAL_DATA_FIELD_LABELS } from '../../shared/vault-schema';

export type DataType = PersonalDataFieldName | 'unknown';
export type Outcome = 'real' | 'fake' | 'denied';

export const DATA_TYPE_LABELS: Record<DataType, string> = {
  ...PERSONAL_DATA_FIELD_LABELS,
  unknown: 'Unknown',
};

export interface DataRecord {
  type: DataType;
  /** Every answer the extension gave, latest last. */
  answers: ResponseType[];
  /** The name of the identity it was last given. */
  persona?: string;
  typed: boolean;
  filled: boolean;
  first: number;
  last: number;
  real: boolean;
  fake: boolean;
  /** Denied, and the site never got this type by any route. */
  denied: boolean;
}

export interface SiteExposure {
  origin: string;
  records: DataRecord[];
  first: number;
  last: number;
}

type Seen = Pick<DataRecord, 'answers' | 'persona' | 'typed' | 'filled' | 'first' | 'last'>;

export function summarizeExposure(
  ledger: PrivacyLedgerEntry[],
  history: SubmissionEntry[],
): SiteExposure[] {
  const sites = new Map<string, Map<DataType, Seen>>();

  function at(origin: string, type: DataType, time: number): Seen {
    const types = sites.get(origin) ?? new Map<DataType, Seen>();
    sites.set(origin, types);
    const seen = types.get(type) ?? {
      answers: [],
      typed: false,
      filled: false,
      first: time,
      last: time,
    };
    types.set(type, seen);
    seen.first = Math.min(seen.first, time);
    seen.last = Math.max(seen.last, time);
    return seen;
  }

  function answer(seen: Seen, response: ResponseType): void {
    seen.answers = [...seen.answers.filter((a) => a !== response), response];
  }

  for (const entry of ledger) {
    for (const type of entry.deniedFields) answer(at(entry.origin, type, entry.at), 'deny');
    for (const [type, response] of Object.entries(entry.disclosedFields) as [
      PersonalDataFieldName,
      ResponseType,
    ][]) {
      const seen = at(entry.origin, type, entry.at);
      answer(seen, response);
      if (response !== 'deny') seen.filled = true;
      const persona = entry.personas?.[type];
      if (persona) seen.persona = persona.name;
    }
  }

  for (const entry of history) {
    for (const field of entry.fields) {
      if (field.dataType === null) continue;
      const seen = at(entry.origin, field.dataType ?? 'unknown', entry.at);
      if (field.filledByExtension) seen.filled = true;
      else seen.typed = true;
    }
  }

  return Array.from(sites, ([origin, types]) => {
    const records = Array.from(types, ([type, seen]): DataRecord => {
      const known = type !== 'unknown';
      const onlyDenied = seen.answers.every((a) => a === 'deny');
      return {
        type,
        ...seen,
        // A fill with no answer behind it is a saved login: the user's own data.
        real: known && (seen.answers.includes('real') || seen.typed || (seen.filled && onlyDenied)),
        fake: seen.answers.some((answer) => ['alias', 'synthetic', 'persona'].includes(answer)),
        denied: seen.answers.includes('deny') && onlyDenied && !seen.typed && !seen.filled,
      };
    });
    return {
      origin,
      records,
      first: Math.min(...records.map((r) => r.first)),
      last: Math.max(...records.map((r) => r.last)),
    };
  }).sort((a, b) => b.last - a.last);
}

export function countSites(sites: SiteExposure[], outcome: Outcome): number {
  return sites.filter((site) => site.records.some((r) => r[outcome])).length;
}

export interface ExposureFilter {
  search: string;
  type: DataType | '';
  outcome: Outcome | '';
}

/**
 * Sites with at least one matching record, holding only the matching ones. The
 * search matches the site's address, or else the name of a type of data.
 */
export function filterExposure(sites: SiteExposure[], filter: ExposureFilter): SiteExposure[] {
  const search = filter.search.trim().toLowerCase();
  return sites.flatMap((site) => {
    const siteMatches = site.origin.toLowerCase().includes(search);
    const records = site.records.filter(
      (r) =>
        (siteMatches || DATA_TYPE_LABELS[r.type].toLowerCase().includes(search)) &&
        (filter.type === '' || r.type === filter.type) &&
        (filter.outcome === '' || r[filter.outcome]),
    );
    return records.length > 0 ? [{ ...site, records }] : [];
  });
}

export function groupByType(
  sites: SiteExposure[],
): { type: DataType; sites: { origin: string; record: DataRecord }[] }[] {
  return (Object.keys(DATA_TYPE_LABELS) as DataType[]).flatMap((type) => {
    const matching = sites.flatMap((site) =>
      site.records
        .filter((r) => r.type === type)
        .map((record) => ({ origin: site.origin, record })),
    );
    return matching.length > 0 ? [{ type, sites: matching }] : [];
  });
}

/** An answer of a record in words: one from an identity names it. */
export function recordAnswer(record: DataRecord, answer: ResponseType): string {
  return answerLabel(answer, answer === 'persona' ? record.persona : undefined);
}

/** How the site got a type of data: the strongest exposure wins, so each type is listed once. */
function outcomeLabel(record: DataRecord): string {
  if (record.real) return RESPONSE_LABELS.real;
  const given = record.answers.filter((a) => a !== 'deny').at(-1);
  if (given) return recordAnswer(record, given);
  return record.denied ? RESPONSE_LABELS.deny : 'Sent';
}

export function summaryChips(records: DataRecord[]): { label: string; fields: string }[] {
  const identities = records
    .map(outcomeLabel)
    .filter((label) => label.startsWith(`${RESPONSE_LABELS.persona} "`));
  const order = [
    RESPONSE_LABELS.real,
    RESPONSE_LABELS.alias,
    ...new Set(identities),
    RESPONSE_LABELS.synthetic,
    'Sent',
    RESPONSE_LABELS.deny,
  ];
  return order.flatMap((label) => {
    const fields = records
      .filter((record) => outcomeLabel(record) === label)
      .map((record) => {
        const name = DATA_TYPE_LABELS[record.type];
        return name.charAt(0).toLowerCase() + name.slice(1);
      });
    return fields.length > 0 ? [{ label, fields: fields.join(', ') }] : [];
  });
}

/** "today", "12 Dec" or, in another year, "12 Dec 2025". */
export function shortDay(time: number, now: number = Date.now()): string {
  const day = new Date(time);
  const today = new Date(now);
  if (day.toDateString() === today.toDateString()) return 'today';
  return day.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: day.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}
