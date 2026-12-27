import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const stylesheets = ['entrypoints/popup/style.css', 'entrypoints/options/style.css'];

describe.each(stylesheets)('%s', (file) => {
  const css = readFileSync(file, 'utf8');

  it('does not let Tailwind scan the whole project', () => {
    expect(css).toMatch(/@import "tailwindcss" source\(none\);/);
  });

  it('lists the folders Tailwind scans, all of which ship in the sources zip', () => {
    const sources = [...css.matchAll(/@source "([^"]+)";/g)].map((match) => match[1] ?? '');
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(existsSync(resolve(dirname(file), source))).toBe(true);
    }
  });
});

it('ships the script that checks the sources build', () => {
  expect(existsSync('scripts/check-sources-build.mjs')).toBe(true);
});
