import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const REMOVED = ['no-ai-slop', 'phase-recap'];
const DOCS = [
  'CLAUDE.md',
  'THIRD_PARTY_NOTICES.md',
  'docs/store/pending.md',
  'docs/changelog/phase-2-recap.md',
];

it.each(REMOVED)('does not ship the %s skill', (name) => {
  expect(existsSync(`.claude/skills/${name}`)).toBe(false);
});

it.each(DOCS)('%s does not mention the removed skills', (file) => {
  const text = readFileSync(file, 'utf8');
  for (const name of REMOVED) expect(text).not.toContain(name);
});
