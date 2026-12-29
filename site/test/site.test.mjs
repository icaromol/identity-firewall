// Run after `astro build` (`pnpm test` does both).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const pages = {
  '/': 'en',
  '/privacy/': 'en',
  '/pt/': 'pt-BR',
  '/pt/privacy/': 'pt-BR',
  '/your-data/': 'en',
  '/security/': 'en',
  '/security/concentration/': 'en',
  '/security/passwords/': 'en',
  '/pt/privacidade/': 'pt-BR',
  '/pt/seguranca/': 'pt-BR',
  '/pt/seguranca/concentracao/': 'pt-BR',
  '/pt/seguranca/senhas/': 'pt-BR',
  '/guide/': 'en',
  '/limitations/': 'en',
  '/backup/': 'en',
  '/search/': 'en',
  '/pt/guia/': 'pt-BR',
  '/pt/limitacoes/': 'pt-BR',
  '/pt/backup/': 'pt-BR',
  '/pt/busca/': 'pt-BR',
};
const html = (route) => read(`dist${route}index.html`);
const fileOf = (path) =>
  join(root, 'dist', path.endsWith('/') ? `${path}index.html` : path);

test('every page has its language and nothing the CSP would block', () => {
  for (const [route, lang] of Object.entries(pages)) {
    const page = html(route);
    assert.match(page, new RegExp(`<html lang="${lang}"`), route);
    const visitCount = '<script defer src="/_vercel/insights/script.js"></script>';
    assert.equal(page.split(visitCount).length, 2, route);
    const searchScript = /<script type="module" src="\/_astro\/[^"]+\.js"><\/script>/;
    const themeScript = '<script src="/theme.js"></script>';
    assert.equal(page.split(themeScript).length, 2, route);
    const rest = page.replace(visitCount, '').replace(themeScript, '');
    assert.equal(searchScript.test(rest), /\/(search|busca)\//.test(route), route);
    assert.doesNotMatch(rest.replace(searchScript, ''), /<script|<style|<iframe|<form[\s>]|\sstyle=|\son[a-z]+=/i, route);
  }
});

test('pages load only their own files, and local links resolve', () => {
  const css = new Set();
  for (const route of Object.keys(pages)) {
    const page = html(route);
    for (const [, tag, url] of page.matchAll(/<(img|source|link)\b[^>]*?(?:src|srcset|href)="([^"]+)"/g)) {
      if (tag === 'link' && /^https?:/.test(url)) continue; // canonical and hreflang
      assert.match(url, /^\//, `${route} loads ${url}`);
      if (url.endsWith('.css')) css.add(url);
    }
    for (const [, url] of page.matchAll(/(?:src|srcset|href)="(\/[^"]*)"/g)) {
      const [path, anchor] = url.split('#');
      if (path.startsWith('/_vercel/')) continue; // served by Vercel
      assert.ok(existsSync(fileOf(path)), `${route}: ${url} is missing`);
      if (anchor) assert.match(readFileSync(fileOf(path), 'utf8'), new RegExp(`id="${anchor}"`), url);
    }
  }
  assert.ok(css.size > 0);
  for (const url of css) {
    assert.doesNotMatch(readFileSync(fileOf(url), 'utf8'), /url\(["']?(https?:|\/\/|data:)/, url);
  }
});

test('the privacy pages follow PRIVACY.md', () => {
  const source = read('../PRIVACY.md').replaceAll('\r\n', '\n');
  const translation = read('src/content/privacy.pt.md');
  const hash = createHash('sha256').update(source).digest('hex');
  assert.match(
    translation,
    new RegExp(`source: ${hash}`),
    'PRIVACY.md changed: update src/content/privacy.pt.md, then its source hash',
  );
  const shape = (text) => ['## ', '### ', '- '].map((mark) => text.split(`\n${mark}`).length);
  assert.deepEqual(shape(translation), shape(source));

  const english = html('/privacy/');
  for (const [, heading] of source.matchAll(/^## (.+)$/gm)) assert.ok(english.includes(heading), heading);
  assert.doesNotMatch(english, /href="docs\//);
  assert.match(english, /Vercel Web Analytics, which sets no cookies/);
  assert.match(english, /Vercel, which logs visits/);
  assert.match(html('/pt/privacy/'), /Vercel, que registra os acessos/);
});

test('vercel.json sends the security headers', () => {
  const [{ source, headers }] = JSON.parse(read('vercel.json')).headers;
  assert.equal(source, '/(.*)');
  const sent = Object.fromEntries(headers.map((h) => [h.key, h.value]));
  assert.match(sent['Content-Security-Policy'], /^default-src 'none';/);
  assert.doesNotMatch(sent['Content-Security-Policy'], /unsafe-|https?:|\*|data:/);
  assert.equal(sent['X-Content-Type-Options'], 'nosniff');
  assert.equal(sent['Referrer-Policy'], 'no-referrer');
});

test('the background is white, and no beige is left', () => {
  const pageCss = [...html('/').matchAll(/href="(\/[^"]+\.css)"/g)].map(([, url]) => readFileSync(fileOf(url), 'utf8'));
  assert.match(pageCss.join(''), /--bg:\s*(light-dark\(|var\(--lightningcss-light,)\s*#fff(fff)?\b/);
  assert.doesNotMatch(pageCss.join(''), /#(fbf1e4|fbf2e5|f6f1e9)/i);
  // First pixel of og.png (RGB): whatever the row filter, it is stored as is.
  const png = readFileSync(join(root, 'public/og.png'));
  const data = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT')
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  assert.deepEqual([...inflateSync(Buffer.concat(data)).subarray(1, 4)], [255, 255, 255]);
});

test('the drawings are decorative and there is one per step', () => {
  for (const route of ['/', '/pt/']) {
    const page = html(route);
    for (const [tag] of page.matchAll(/<svg\b[^>]*>/g)) assert.match(tag, /aria-hidden="true"/, tag);
    const steps = page.match(/<ol class="cards steps">.*?<\/ol>/s)[0];
    assert.equal(steps.match(/<svg\b/g).length, 4, route);
  }
});

test('only the headline variants and the search are kept out of search engines', () => {
  for (const route of Object.keys(pages)) {
    const variant = /\/(security|seguranca)\/.+\/|\/(search|busca)\//.test(route);
    assert.equal(/name="robots" content="noindex"/.test(html(route)), variant, route);
  }
});

test('the menu links the argument pages in both languages', () => {
  for (const [route, lang] of Object.entries(pages)) {
    const menu = html(route).match(/<nav[\s\S]*?<\/nav>/)[0];
    const links = lang === 'en' ? ['/your-data/', '/security/'] : ['/pt/privacidade/', '/pt/seguranca/'];
    for (const link of links) assert.ok(menu.includes(`href="${link}"`), `${route}: ${link}`);
  }
});

test('every page has a preview image, and the sitemap lists only the indexable ones', () => {
  for (const route of Object.keys(pages)) assert.match(html(route), /property="og:image"/, route);
  const map = readFileSync(fileOf('/sitemap-0.xml'), 'utf8');
  const listed = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
  const indexable = Object.keys(pages).filter((route) => !html(route).includes('content="noindex"'));
  assert.deepEqual(listed.sort(), indexable.sort());
  assert.match(readFileSync(fileOf('/robots.txt'), 'utf8'), /Sitemap: https:\/\/\S+\/sitemap-index\.xml/);
});

test('the translated guides follow docs/', () => {
  for (const name of ['user-guide', 'limitations', 'backup-and-recovery']) {
    const source = read(`../docs/${name}.md`).replaceAll('\r\n', '\n');
    const translation = read(`src/content/${name}.pt.md`);
    const hash = createHash('sha256').update(source).digest('hex');
    assert.ok(translation.includes(`source: ${hash}`), `docs/${name}.md changed: update its translation`);
  }
});

test('the search indexes point to pages and sections that exist', () => {
  for (const lang of ['en', 'pt']) {
    const entries = JSON.parse(readFileSync(fileOf(`/search-${lang}.json`), 'utf8'));
    assert.ok(entries.length > 20, lang);
    for (const { url } of entries) {
      const [path, anchor] = url.split('#');
      assert.equal(path.startsWith('/pt/'), lang === 'pt', url);
      if (anchor) assert.ok(html(path).includes(`id="${anchor}"`), url);
      else assert.ok(existsSync(fileOf(path)), url);
    }
  }
});

test('the search covers the privacy policy and the landing page', () => {
  for (const [lang, home, telemetry] of [
    ['en', '/', /telemetry/i],
    ['pt', '/pt/', /telemetria/i],
  ]) {
    const entries = JSON.parse(readFileSync(fileOf(`/search-${lang}.json`), 'utf8'));
    const privacy = entries.filter(({ url }) => url.startsWith(`${home}privacy/`));
    const text = (list) => list.map((entry) => `${entry.title} ${entry.text}`).join(' ');
    assert.match(text(privacy), telemetry, lang);
    assert.match(text(privacy), /Vercel/, lang);
    for (const [, id] of html(`${home}privacy/`).matchAll(/<h[23] id="([^"]+)"/g))
      assert.ok(privacy.some(({ url }) => url === `${home}privacy/#${id}`), `${lang}: ${id}`);
    for (const anchor of ['what', 'how', 'install', 'limitations'])
      assert.ok(entries.some(({ url }) => url === `${home}#${anchor}`), `${lang}: ${anchor}`);
    assert.match(text(entries.filter(({ url }) => url === `${home}#install`)), /pnpm build/, lang);
  }
});

test('the MiniSearch license ships with the site', () => {
  assert.equal(read('dist/minisearch-license.txt'), read('node_modules/minisearch/LICENSE.txt'));
  assert.match(html('/search/'), /href="\/minisearch-license\.txt"/);
});

test('the theme button starts on auto and the patterns match the brand files', () => {
  for (const [route, lang] of Object.entries(pages)) {
    const [button] = html(route).match(/<button class="theme"[^>]*>/);
    assert.match(button, /data-mode="auto"/, route);
    assert.match(button, lang === 'en' ? /data-label="Theme"/ : /data-label="Tema"/, route);
  }
  for (const mode of ['light', 'dark'])
    assert.equal(read(`public/pattern-${mode}.svg`), read(`../brand/pattern/formmask-pattern-${mode}.svg`), mode);
});
