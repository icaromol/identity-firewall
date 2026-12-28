import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { ALIAS_DATA_COLLECTION, ALIAS_ORIGINS } from './shared/aliasProviders';

// See https://wxt.dev/api/config.html
// Permissions are kept minimal on purpose — see docs/security-model.md
// ("minimal permissions") and docs/plans/phase-1-extension-foundation.md
// (M1). Phase 1 needed local storage only; no host_permissions are
// declared, since content-script `matches` does not require one.
//
// 'activeTab' added for Phase 3 M4 -- the approval UI needs to know which
// site the popup is open for (browser.tabs.query({active, currentWindow})),
// and without ANY tab-related permission, Chrome strips `url`/`title` from
// the returned Tab object entirely. 'activeTab' is the deliberately minimal
// choice here over the broader 'tabs' permission: it grants access to only
// the one tab the user is looking at, only for the session after they
// invoke the extension (e.g. by opening this very popup) -- not standing
// visibility into every open tab's URL the way 'tabs' would be, and it
// doesn't trigger Chrome's "read your browsing history" permission warning.
// Known, accepted limitation: Playwright can't simulate the real toolbar
// click that grants activeTab (same limitation Phase 1's M6 already
// documented for clicking the action icon at all), so the full
// detect -> approve -> autofill loop needs manual verification in a real
// browser (docs/plans/phase-3-identity-firewall.md's M6) rather than an
// e2e test asserting on it end-to-end.
//
// 'idle' added for Phase 7 Part A -- background/settings/idleLock.ts's
// auto-lock mechanism (docs/plans/autolock-and-configuration.md).
// Doesn't trigger a Chrome permission warning at all.
export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  // The website is a separate package, not part of the add-on's source.
  zip: { excludeSources: ['site/**'] },
  // AGPL: every copy of the built extension carries the license.
  hooks: {
    'build:publicAssets': (wxt, files) => {
      files.push({ absoluteSrc: resolve(wxt.config.root, 'LICENSE'), relativeDest: 'LICENSE.txt' });
    },
  },
  // Each alias provider's host is optional: asked for only when the user
  // connects that provider (ADR-023). Manifest V2 (the Firefox build) lists it
  // with the optional permissions.
  //
  // The Firefox id cannot change after the first signed version. The only data
  // that leaves the browser is for the connected alias provider, and only once
  // the user connects it: the API key (authenticationInfo) and the site address
  // (browsingActivity).
  manifest: ({ browser, manifestVersion }) => ({
    // Only the name and the description are translated, for the store pages
    // (public/_locales). The interface is in English.
    name: '__MSG_extensionName__',
    description: '__MSG_extensionDescription__',
    default_locale: 'en',
    permissions: ['storage', 'activeTab', 'idle'],
    ...(manifestVersion === 3
      ? { optional_host_permissions: ALIAS_ORIGINS }
      : { optional_permissions: ALIAS_ORIGINS }),
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'identity-firewall@icaromol.github.io',
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['none'],
            optional: ALIAS_DATA_COLLECTION,
          },
        },
      },
    }),
  }),
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
