import Papa from 'papaparse';
import { type CanonicalOrigin, normalizeOrigin } from './origin';

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 10_000;

export type BrowserCsvSource = 'chromium' | 'firefox';

export interface BrowserLogin {
  origin: CanonicalOrigin;
  username: string | null;
  password: string;
  changedAt: number | null;
}

export type SkipReason = 'not-a-website' | 'no-password' | 'invalid-url' | 'invalid-row';

export interface SkippedRow {
  line: number;
  site: string;
  reason: SkipReason;
}

export interface BrowserCsv {
  source: BrowserCsvSource;
  logins: BrowserLogin[];
  skipped: SkippedRow[];
}

const ANDROID_SCHEME = /^android:\/\//i;
const PACKAGE_NAME = /^[A-Za-z0-9._-]+$/;

// Chromium's android:// urls carry a base64 hash that may contain "/", which
// the WHATWG parser would take for the end of the host.
function androidSite(raw: string): string {
  const rest = raw.slice('android://'.length);
  const name = rest.slice(rest.lastIndexOf('@') + 1).split(/[/?#]/)[0] ?? '';
  return PACKAGE_NAME.test(name) ? `android://${name}` : 'android://';
}

function classifyUrl(
  raw: string,
): { origin: CanonicalOrigin } | { reason: SkipReason; site: string } {
  const text = raw.trim();
  if (text === '') return { reason: 'invalid-url', site: '' };
  if (ANDROID_SCHEME.test(text)) return { reason: 'not-a-website', site: androidSite(text) };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { reason: 'invalid-url', site: '' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      reason: 'not-a-website',
      site: url.host ? `${url.protocol}//${url.host}` : url.protocol,
    };
  }
  return { origin: normalizeOrigin(text) };
}

function readHeader(record: string[]): { source: BrowserCsvSource; columns: Map<string, number> } {
  const columns = new Map<string, number>();
  record.forEach((cell, index) => {
    const name = cell.toLowerCase();
    if (!columns.has(name)) columns.set(name, index);
  });
  if (!columns.has('url') || !columns.has('username') || !columns.has('password')) {
    throw new Error('This file is not a password export from Chrome, Edge, Brave or Firefox.');
  }
  const source = columns.has('guid') || columns.has('timepasswordchanged') ? 'firefox' : 'chromium';
  return { source, columns };
}

export function parseBrowserCsv(text: string): BrowserCsv {
  if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    throw new Error('This file is too large to import.');
  }
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  if (body.trim() === '') throw new Error('This file is empty.');

  const parsed = Papa.parse<string[]>(body, { delimiter: ',', skipEmptyLines: false });
  if (parsed.errors.length > 0) throw new Error('This file is not a valid CSV file.');
  const records = parsed.data;
  const last = records[records.length - 1];
  if (last?.length === 1 && last[0] === '') records.pop();
  if (records.length - 1 > MAX_CSV_ROWS) throw new Error('This file has too many rows to import.');

  const header = records[0] as string[];
  const { source, columns } = readHeader(header);
  const urlAt = columns.get('url') as number;
  const usernameAt = columns.get('username') as number;
  const passwordAt = columns.get('password') as number;
  const changedAtColumn = columns.get('timepasswordchanged');

  const logins: BrowserLogin[] = [];
  const skipped: SkippedRow[] = [];

  for (let index = 1; index < records.length; index++) {
    const record = records[index] as string[];
    if (record.length === 1 && record[0] === '') continue;
    const line = index + 1;
    if (record.length !== header.length) {
      skipped.push({ line, site: '', reason: 'invalid-row' });
      continue;
    }
    const site = classifyUrl(record[urlAt] as string);
    if (!('origin' in site)) {
      skipped.push({ line, site: site.site, reason: site.reason });
      continue;
    }
    const password = record[passwordAt] as string;
    if (password === '') {
      skipped.push({ line, site: site.origin, reason: 'no-password' });
      continue;
    }
    const username = record[usernameAt] as string;
    const changed = changedAtColumn === undefined ? '' : (record[changedAtColumn] as string);
    logins.push({
      origin: site.origin,
      username: username === '' ? null : username,
      password,
      changedAt: /^\d{1,15}$/.test(changed) ? Number(changed) : null,
    });
  }

  return { source, logins, skipped };
}
