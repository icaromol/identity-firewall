import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../../wxt.config';

type Manifest = { name: string; description: string; default_locale?: string };
type Messages = Record<string, { message: string }>;

const read = (path: string) => readFileSync(path, 'utf8');
const messages = (locale: string): Messages =>
  JSON.parse(read(`public/_locales/${locale}/messages.json`));
const manifests = [
  { browser: 'chrome', manifestVersion: 3 },
  { browser: 'firefox', manifestVersion: 2 },
].map((env) => (config.manifest as (env: unknown) => Manifest)(env));

const key = (value: string) => /^__MSG_(\w+)__$/.exec(value)?.[1] ?? '';
const [{ name, description }] = manifests as [Manifest];

it('takes only the name and the description from _locales, in Chrome and Firefox', () => {
  for (const manifest of manifests) {
    expect(manifest.default_locale).toBe('en');
    expect([manifest.name, manifest.description]).toEqual([name, description]);
    expect(JSON.stringify(manifest).match(/__MSG_\w+__/g)).toHaveLength(2);
  }
});

it('ships English and Brazilian Portuguese, each with exactly those messages', () => {
  expect(readdirSync('public/_locales').sort()).toEqual(['en', 'pt_BR']);
  for (const locale of ['en', 'pt_BR']) {
    expect(Object.keys(messages(locale))).toEqual([key(name), key(description)]);
  }
});

it.each([
  ['en', 'docs/store/listing-en.md'],
  ['pt_BR', 'docs/store/listing-pt-BR.md'],
])('%s fits the store limits and matches %s', (locale, listing) => {
  const text = messages(locale);
  const shownName = text[key(name)]?.message ?? '';
  const summary = text[key(description)]?.message ?? '';
  // 50 is the AMO limit for a name (Chrome allows 75); 132 is Chrome's for the description.
  expect(shownName).toBe('Identity Firewall');
  expect(shownName.length).toBeLessThanOrEqual(50);
  expect(summary.length).toBeGreaterThan(0);
  expect(summary.length).toBeLessThanOrEqual(132);
  expect(read(listing)).toContain(summary);
});
