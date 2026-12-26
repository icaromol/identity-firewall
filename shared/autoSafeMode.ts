// Local, network-free rule that turns Safe Mode on by itself for government
// and financial origins. Deliberately incomplete -- see docs/security-model.md.
// A false positive only costs an extra prompt; a miss falls back to the
// manual per-site toggle.

export type AutoSafeModeReason = 'government' | 'financial';

const GOVERNMENT_TLDS = new Set(['gov', 'mil', 'jus']);

// Second-level labels that mark a government/military/judiciary branch under
// a two-letter country TLD (gov.br, jus.br, gov.uk, gob.mx, gouv.fr, ...).
const GOVERNMENT_SECOND_LEVEL_LABELS = new Set(['gov', 'mil', 'jus', 'gob', 'gouv']);

const FINANCIAL_SUFFIXES = ['b.br', 'bank'];

// Reviewable list of registrable financial domains; subdomains match too.
const FINANCIAL_DOMAINS = [
  'americanexpress.com',
  'bankofamerica.com',
  'barclays.co.uk',
  'binance.com',
  'bradesco.com.br',
  'bb.com.br',
  'capitalone.com',
  'chase.com',
  'citi.com',
  'coinbase.com',
  'fidelity.com',
  'hsbc.com',
  'inter.co',
  'itau.com.br',
  'nubank.com.br',
  'paypal.com',
  'revolut.com',
  'santander.com.br',
  'schwab.com',
  'vanguard.com',
  'wellsfargo.com',
  'wise.com',
];

function endsWithSuffix(host: string, suffix: string): boolean {
  return host.endsWith(`.${suffix}`);
}

export function getAutoSafeModeReason(origin: string): AutoSafeModeReason | null {
  const host = new URL(origin).hostname.toLowerCase().replace(/\.$/, '');
  const labels = host.split('.');
  const tld = labels[labels.length - 1] ?? '';
  const secondLevel = labels[labels.length - 2] ?? '';

  if (labels.length >= 2) {
    if (GOVERNMENT_TLDS.has(tld)) return 'government';
    if (tld.length === 2 && GOVERNMENT_SECOND_LEVEL_LABELS.has(secondLevel)) return 'government';
  }

  if (FINANCIAL_SUFFIXES.some((s) => endsWithSuffix(host, s))) return 'financial';
  if (FINANCIAL_DOMAINS.some((d) => host === d || endsWithSuffix(host, d))) return 'financial';

  return null;
}
