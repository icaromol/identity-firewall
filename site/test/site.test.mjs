// Run after `astro build` (`pnpm test` does both).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const pages = {
  '/': 'en',
  '/privacy/': 'en',
  '/pt/': 'pt-BR',
  '/pt/privacy/': 'pt-BR',
};
const html = (route) => read(`dist${route}index.html`);
const fileOf = (path) =>
  join(root, 'dist', path.endsWith('/') ? `${path}index.html` : path);

test('every page has its language and nothing the CSP would block', () => {
  for (const [route, lang] of Object.entries(pages)) {
    const page = html(route);
    assert.match(page, new RegExp(`<html lang="${lang}"`), route);
    assert.doesNotMatch(page, /<script|<style|<iframe|<form[\s>]|\sstyle=|\son[a-z]+=/i, route);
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
  assert.match(english, /no analytics, no cookies/);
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
