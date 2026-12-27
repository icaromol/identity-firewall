// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { icon } from '../../content/inPageButtons';

it('draws the 16px mark of brand/ on the in-page buttons', () => {
  const source = readFileSync('brand/identity-firewall-icon-16.svg', 'utf8');
  const expected = new DOMParser().parseFromString(source, 'image/svg+xml');
  const paths = (root: ParentNode) =>
    [...root.querySelectorAll('path')].map((p) => [p.getAttribute('fill'), p.getAttribute('d')]);

  expect(paths(expected).length).toBeGreaterThan(0);
  expect(paths(icon(document))).toEqual(paths(expected));
});

it('sets headings in Gabarito, the face of the logo', () => {
  const theme = readFileSync('assets/theme.css', 'utf8');
  expect(theme).toContain('--font-heading: "Gabarito",');
  expect(theme).toContain('./fonts/gabarito-700.woff2');
});
