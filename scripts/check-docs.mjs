import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const STALE = [
  ['README.md', /Phase 1 in progress/i],
  ['CLAUDE.md', /IndexedDB|Brainstorm-Briefing|archive\/business-context/],
  ['docs/browser-architecture.md', /IndexedDB/],
  ['docs/data-model.md', /background\/\S*passwordGenerator/],
];

const [mode, ...args] = process.argv.slice(2);
const errors = [];

if (mode === 'links') {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'],
    {
      encoding: 'utf8',
    },
  )
    .split('\n')
    .filter((f) => f && !f.startsWith('.claude/') && existsSync(f));
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
    for (const [, target] of text.matchAll(/\]\(<?([^)>\s]+)/g)) {
      if (/^([a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
      // The site resolves the links of the translated guides from docs/ (site/src/docs.ts).
      const base = file.startsWith('site/src/content/') ? 'docs' : path.dirname(file);
      const resolved = path.join(base, decodeURIComponent(target.split('#')[0]));
      if (!existsSync(resolved)) errors.push(`${file}: broken link ${target}`);
    }
  }
} else if (mode === 'stale') {
  for (const [file, pattern] of STALE) {
    if (!existsSync(file)) errors.push(`${file}: missing`);
    else if (pattern.test(readFileSync(file, 'utf8')))
      errors.push(`${file}: still matches ${pattern}`);
  }
} else if (mode === 'require' && args.length > 0) {
  for (const file of args) {
    if (!existsSync(file)) errors.push(`${file}: missing`);
    else if (statSync(file).size < 200) errors.push(`${file}: under 200 bytes`);
  }
} else {
  console.error('usage: check-docs.mjs links | stale | require <file>...');
  process.exit(2);
}

for (const error of errors) console.error(error);
console.log(`${mode}: ${errors.length} error(s)`);
process.exit(errors.length ? 1 : 0);
