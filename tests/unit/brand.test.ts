// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  CHOICE_TEXT,
  drawing,
  FORM_BUTTON_TEXT,
  LOCKED_TEXT,
  lettering,
  NOT_FILLED_TEXT,
  report,
} from '../../content/inPageButtons';
import { PERSONAL_DATA_FIELD_LABELS } from '../../shared/vault-schema';

it.each(['identity-firewall-icon-inpage', 'identity-firewall-fill-label'])(
  'draws brand/%s.svg whole on the in-page buttons',
  (name) => {
    const source = readFileSync(`brand/${name}.svg`, 'utf8');
    const expected = new DOMParser().parseFromString(source, 'image/svg+xml');
    const paths = (root: ParentNode) =>
      [...root.querySelectorAll('path')].map((p) =>
        ['fill', 'fill-rule', 'd'].map((a) => p.getAttribute(a)),
      );

    expect(paths(expected).length).toBeGreaterThan(0);
    const drawn = drawing(document, source);
    expect(paths(drawn)).toEqual(paths(expected));
    for (const attribute of ['viewBox', 'width', 'height']) {
      expect(drawn.getAttribute(attribute)).toBe(expected.documentElement.getAttribute(attribute));
    }
  },
);

it('draws every fixed text of the in-page menu in Gabarito, with its words still readable', () => {
  const labels = Object.values(PERSONAL_DATA_FIELD_LABELS);
  const texts = [
    'Identity Firewall',
    FORM_BUTTON_TEXT,
    LOCKED_TEXT,
    NOT_FILLED_TEXT,
    labels.join(', '),
    ...Object.values(CHOICE_TEXT).flatMap((c) => [c.name, c.about]),
    ...report({ filled: labels, failed: labels, useIcon: labels, byHand: labels }),
  ];
  for (const value of texts) {
    const [spoken, shown] = lettering(document, value, 12, '#141f4d').children;
    expect(spoken?.textContent).toBe(value);
    // Nothing left as system-font text.
    expect(shown?.textContent?.trim(), value).toBe('');
    expect(shown?.querySelectorAll('svg')).toHaveLength(value.split(' ').length);
  }
});

it('draws the menu descriptions in the regular weight, not the bold one', () => {
  for (const { about } of Object.values(CHOICE_TEXT)) {
    const [spoken, shown] = lettering(document, about, 11.5, '#4a5478', 'regular').children;
    expect(spoken?.textContent).toBe(about);
    expect(shown?.textContent?.trim(), about).toBe('');
    const bold = lettering(document, about, 11.5, '#4a5478').children[1];
    expect(shown?.querySelector('path')?.getAttribute('d')).not.toBe(
      bold?.querySelector('path')?.getAttribute('d'),
    );
  }
});

it('leaves a word it has no outline for as text', () => {
  const shown = lettering(document, 'ação ok', 12, '#141f4d').children[1];
  expect(shown?.textContent).toBe('ação ');
  expect(shown?.querySelector('svg')?.getAttribute('viewBox')).toBeTruthy();
  expect(shown?.querySelectorAll('svg')).toHaveLength(1);
});

it('keeps the extension white: no beige in the theme or on any surface', () => {
  const theme = readFileSync('assets/theme.css', 'utf8');
  expect(theme).not.toMatch(/biscuit|sunbeam|#fbf1e4/);
  const sources = readdirSync('.', { recursive: true, encoding: 'utf8' }).filter((file) =>
    /^(components|entrypoints)\/.*\.(vue|css)$/.test(file),
  );
  expect(sources.length).toBeGreaterThan(10);
  for (const file of sources) {
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/biscuit|sunbeam/);
  }
});

it('sets headings in Gabarito, the face of the logo', () => {
  const theme = readFileSync('assets/theme.css', 'utf8');
  expect(theme).toContain('--font-heading: "Gabarito",');
  expect(theme).toContain('./fonts/gabarito-700.woff2');
});
