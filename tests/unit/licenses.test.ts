import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import pkg from '../../package.json';

const notices = readFileSync('public/THIRD_PARTY_LICENSES.txt', 'utf8');

it.each(Object.keys(pkg.dependencies))('ships the license text of %s', (name) => {
  // Only a section header counts: "vue" also appears inside "@lucide/vue" and in URLs.
  expect(notices).toMatch(new RegExp(`^={10,}\n${name}[ ,]`, 'm'));
});
