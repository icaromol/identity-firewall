import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALIAS_PROVIDER_INFO, CONNECTABLE_PROVIDERS } from '../../shared/aliasProviders';
import config from '../../wxt.config';

type Manifest = { optional_host_permissions?: string[]; optional_permissions?: string[] };
const manifest = (config.manifest as (env: unknown) => Manifest)({
  browser: 'chrome',
  manifestVersion: 3,
});
const hosts = (manifest.optional_host_permissions ?? []).map((pattern) => new URL(pattern).host);

const read = (path: string) => readFileSync(path, 'utf8');
const DOCS = {
  'PRIVACY.md': read('PRIVACY.md'),
  'docs/store/chrome-web-store.md': read('docs/store/chrome-web-store.md'),
  'docs/store/firefox-amo.md': read('docs/store/firefox-amo.md'),
  'docs/store/listing-en.md': read('docs/store/listing-en.md'),
  'docs/store/listing-pt-BR.md': read('docs/store/listing-pt-BR.md'),
  'components/ui/ConsentGate.vue': read('components/ui/ConsentGate.vue'),
};

describe('every alias provider host in the manifest is documented', () => {
  it('lists one host per provider', () => {
    expect(hosts).toEqual(CONNECTABLE_PROVIDERS.map((name) => ALIAS_PROVIDER_INFO[name].host));
  });

  it.each(Object.entries(DOCS))('%s names each host', (_file, text) => {
    for (const host of hosts) expect(text).toContain(host);
  });

  it.each(Object.entries(DOCS))('%s names each provider', (_file, text) => {
    for (const name of CONNECTABLE_PROVIDERS) {
      expect(text).toContain(ALIAS_PROVIDER_INFO[name].label);
    }
  });
});

describe('the site text and the notices follow the providers', () => {
  const site = read('site/src/i18n.ts');

  it('does not say addy.io is the only host the extension talks to', () => {
    expect(site).not.toContain('talks to app.addy.io and nothing else');
    expect(site).not.toContain('fala com app.addy.io e mais nada');
    expect(site).toContain('app.simplelogin.io');
  });

  it('carries the Aliasfill MIT notice', () => {
    expect(read('THIRD_PARTY_NOTICES.md')).toContain('Aliasfill');
  });
});
