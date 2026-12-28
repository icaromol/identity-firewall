import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

// Canonical and Open Graph addresses must be absolute. Vercel names the
// production host at build time; SITE_URL overrides it (a custom domain).
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export default defineConfig({
  site: process.env.SITE_URL ?? `https://${host ?? 'identityfirewall.vercel.app'}`,
  trailingSlash: 'always',
  // The headline variants are noindex, so they stay out of the sitemap too.
  integrations: [sitemap({ filter: (page) => !/\/(security|seguranca)\/[^/]+\/|\/(search|busca)\//.test(page) })],
  // The CSP in vercel.json allows no inline style or script.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
});
