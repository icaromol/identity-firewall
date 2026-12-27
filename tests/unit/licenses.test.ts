import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import pkg from '../../package.json';

const notices = readFileSync('public/THIRD_PARTY_LICENSES.txt', 'utf8');

it.each(Object.keys(pkg.dependencies))('ships the license text of %s', (name) => {
  // Only a section header counts: "vue" also appears inside "@lucide/vue" and in URLs.
  expect(notices).toMatch(new RegExp(`^={10,}\n${name}[ ,]`, 'm'));
});

it.each(readdirSync('assets/fonts'))('ships the license of the font %s', (file) => {
  const family = file.replace(/-\d+\.woff2$/, '').replaceAll('-', ' ');
  // Split on the "=" rules so each header is followed by its own body, never a neighbour's.
  const parts = notices.split(/^={10,}$/m);
  const header = parts.findIndex((part) => new RegExp(`^\\n${family} \\d.*OFL`, 'i').test(part));
  expect(header).toBeGreaterThan(-1);
  const section = parts[header + 1];
  expect(section).toMatch(/^Copyright \d{4} /m);
  expect(section).toContain('SIL OPEN FONT LICENSE Version 1.1');
  expect(section).toContain('PERMISSION & CONDITIONS');
  expect(section).toContain('TERMINATION');
});
