// What a field is called on the page -- never what is in it (ADR-021).

import { sanitizeLabel } from '../shared/label';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export const HIDDEN_LABEL = '(label hidden)';
const UNNAMED_LABEL = '(no label)';

// Where a value can sit inside a <label>.
const HOLDS_VALUES = 'input,textarea,select,script,style,output,[contenteditable]';

// Inputs whose value is not something the user typed.
const NOT_TYPED = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'range']);

// The first label seen wins: it is read before the user types, so a page that
// later rewrites it around the typed text does not get that text recorded.
const seen = new WeakMap<Element, string>();

function textOf(node: Node): string {
  if (node instanceof Text) return node.data;
  if (node instanceof Element && Element.prototype.matches.call(node, HOLDS_VALUES)) return '';
  return Array.from(node.childNodes, textOf).join('');
}

function describe(el: Field): string {
  const attr = (name: string) => el.getAttribute(name);
  // A radio's own label is the answer itself, so its group names it instead.
  const candidates: (Node | string | null | undefined)[] =
    el instanceof HTMLInputElement && el.type === 'radio'
      ? [el.closest('fieldset')?.querySelector('legend'), attr('name')]
      : [
          ...Array.from(el.labels ?? []),
          ...(attr('aria-labelledby') ?? '')
            .split(/\s+/)
            .map((id) => Document.prototype.getElementById.call(el.ownerDocument, id)),
          attr('aria-label'),
          attr('placeholder'),
          attr('title'),
          attr('name'),
          attr('id'),
        ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const label = sanitizeLabel(typeof candidate === 'string' ? candidate : textOf(candidate));
    if (label) return label;
  }
  return UNNAMED_LABEL;
}

// Lower case, with punctuation and spacing reduced to single spaces.
function fold(text: string): string {
  return text
    .slice(0, 200)
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

// A select shows its option's text, which is rarely the value itself.
function valuesOf(el: Field): string[] {
  if (!(el instanceof HTMLSelectElement)) return NOT_TYPED.has(el.type) ? [] : [el.value];
  return Array.from(el.selectedOptions)
    .filter((option) => option.value !== '' && !option.disabled)
    .flatMap((option) => [option.value, option.text]);
}

/** The start of each typed or chosen value, to keep it out of a label that echoes it. */
export function typedValues(fields: Field[]): string[] {
  return fields
    .flatMap(valuesOf)
    .map((value) => fold(value).slice(0, 16).trim())
    .filter((value) => value.replaceAll(' ', '').length >= 2);
}

// Very short values only count as whole words, so "42" does not hide every
// label that happens to contain those two characters.
function echoes(label: string, value: string): boolean {
  const words = fold(label);
  const squashed = value.replaceAll(' ', '');
  return squashed.length < 3
    ? ` ${words} `.includes(` ${value} `)
    : words.replaceAll(' ', '').includes(squashed);
}

export function fieldLabel(el: Field, typed: string[]): string {
  let label = seen.get(el);
  if (label === undefined) {
    label = describe(el);
    seen.set(el, label);
  }
  if (label === UNNAMED_LABEL) return label;
  return typed.some((value) => echoes(label, value)) ? HIDDEN_LABEL : label;
}
