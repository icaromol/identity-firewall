// The small button beside each recognised field and its menu of choices
// (ADR-029). Everything is drawn in a closed shadow root, so the page's CSS
// does not reach it and the page's scripts cannot read or click it. The menu
// never holds a value: a choice asks background, which checks this tab and
// origin and sends the one chosen value back through AUTOFILL_FIELDS. Real
// data is never offered or written from here: that is the popup's. The names
// of the identities exist only in the closed root, which looks the same
// however many there are.

import { browser } from 'wxt/browser';
import LABEL from '../brand/identity-firewall-fill-label.svg?raw';
// Inlined as text: the page is offered no extension resource to load. All text
// is Gabarito drawn as outlines, because loading the font would show the page.
import GLYPHS from '../brand/identity-firewall-glyphs.json';
import REGULAR from '../brand/identity-firewall-glyphs-regular.json';
import MARK from '../brand/identity-firewall-icon-inpage.svg?raw';
import { getFieldKey } from '../shared/fieldKey';
import type {
  ExtensionMessage,
  GetInPageFieldsResponse,
  InPageChoice,
  InPageField,
  InPageFillAllResponse,
  InPageFillResponse,
  MessageResponse,
} from '../shared/messages';
import { normalizeOrigin } from '../shared/origin';
import { generatePassword } from '../shared/passwordGenerator';
import { RESPONSE_LABELS } from '../shared/plainLabels';
import type { PersonaRef } from '../shared/vault-schema';
import { fillNewPassword } from './autofill';
import {
  type DetectableFieldElement,
  extractForms,
  getDetectableFields,
  isSettled,
} from './formDetection';
import {
  type Box,
  BUTTON_SIZE,
  buttonBox,
  FORM_BUTTON_HEIGHT,
  FORM_BUTTON_WIDTH,
  formButtonBox,
  GAP,
  HEADING_HEIGHT,
  headingBox,
  ITEM_HEIGHT,
  itemBox,
  MENU_PADDING,
  MENU_WIDTH,
  menuOrigin,
} from './inPageLayout';
import { newPasswordTargets, takesNewPassword } from './newPassword';
import { isVisible, native } from './visibility';

// A button or menu counts clicks only once it has been drawn where it was put
// for this long: the page may have just slid or uncovered it under the pointer.
export const STABLE_MS = 500;
const REFRESH_MS = 500;

type Text = { name: string; about: string };

export const CHOICE_TEXT: Record<InPageChoice, Text> = {
  alias: { name: RESPONSE_LABELS.alias, about: 'Forwards to your own inbox' },
  synthetic: { name: RESPONSE_LABELS.synthetic, about: 'Made-up value, just for this site' },
  persona: { name: RESPONSE_LABELS.persona, about: 'Pick one of your identities' },
};
// The picker has the same two rows however many identities there are, so its
// shape tells the page nothing about them.
export const PICK_HEADING = 'Which identity?';
export const PICK_ABOUT = 'Fill with this identity';
export const NEXT_TEXT: Text = { name: 'Another identity', about: 'Shows the next one' };
export const NO_PERSONA_TEXT: Text = {
  name: 'No identity yet',
  about: 'Create one in the Dashboard',
};
export const PASSWORD_HEADING = 'Password';
export const GENERATE_TEXT: Text = {
  name: 'Generate password',
  about: 'Random, also fills the confirmation',
};
export const PASSWORD_LENGTH = 20;
export const LOCKED_TEXT =
  'Identity Firewall is locked. Unlock it from the toolbar button, then click here again.';
export const FORM_BUTTON_TEXT = 'Fill with ID Firewall';
export const NOT_FILLED_TEXT =
  'Nothing was filled: the field is hidden or covered, or the page changed.';
const NAVY = '#141f4d';
const WHITE = '#ffffff';
const TINT = '#eef2fc';
const TINT_HOVER = '#d9e2f8';
const MUTED = '#4a5478';
const TEXT = {
  'font-family': 'system-ui, sans-serif',
  'font-size': '13px',
  'font-weight': '400',
  'line-height': '1.3',
  color: NAVY,
  'text-align': 'left',
  'letter-spacing': 'normal',
  'text-transform': 'none',
  'box-sizing': 'border-box',
  'pointer-events': 'auto',
  visibility: 'visible',
  opacity: '1',
};

type Send = (message: ExtensionMessage) => Promise<MessageResponse>;

// Something drawn in the shadow root that a click relies on.
interface Watched {
  el: HTMLElement;
  // Where it was put; null while a button's field is not rendered.
  box: Box | null;
  // When it was last put somewhere or seen not drawn there.
  since: number;
}

// A button beside a field or a password field (opens its menu) or at the top of
// a form (fills it).
interface Tracked extends Watched {
  anchor: HTMLElement;
  kind: 'field' | 'password' | 'form';
}

interface OpenMenu {
  el: HTMLDivElement;
  owner: Tracked;
  // The heading and the choices.
  watched: Watched[];
}

// A row of the menu, and what a click that passed every check does.
interface Item extends Text {
  pick: () => void;
}

// Inline and !important: no page rule can win, and no style-src policy applies.
export function css(el: ElementCSSInlineStyle, props: Record<string, string>): void {
  for (const [name, value] of Object.entries(props)) el.style.setProperty(name, value, 'important');
}

function keyOf(el: DetectableFieldElement, index: number): string {
  return getFieldKey({ name: el.name || null, id: el.id || null }, index);
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return (['left', 'top', 'width', 'height'] as const).every(
    (side) => Math.abs(a[side] - b[side]) < 0.5,
  );
}

/** What a fill did, in field labels only. */
export function report(done: InPageFillAllResponse): string[] {
  const { filled, failed, useIcon, byHand, aliasError } = done;
  const lines = [filled.length > 0 ? `Filled: ${filled.join(', ')}.` : 'Nothing was filled.'];
  if (failed.length > 0) {
    lines.push(`Failed (hidden, covered or no alias): ${failed.join(', ')}.`);
  }
  if (aliasError) lines.push(`No alias: ${aliasError}`);
  if (useIcon.length > 0) {
    lines.push(
      `Left empty, real data: ${useIcon.join(', ')}. Use the Identity Firewall toolbar button.`,
    );
  }
  if (byHand.length > 0) lines.push(`Required, fill by hand: ${byHand.join(', ')}.`);
  return lines;
}

// One of the drawings in brand/: its size and its filled paths.
export function drawing(doc: Document, source: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  for (const name of ['viewBox', 'width', 'height']) {
    svg.setAttribute(name, source.match(new RegExp(` ${name}="([^"]+)"`))?.[1] ?? '');
  }
  svg.setAttribute('aria-hidden', 'true');
  // Hit tests see through it, so the button itself is what is on top.
  css(svg, { display: 'block', flex: 'none', 'pointer-events': 'none' });
  const paths = source.matchAll(/<path fill="(#[0-9a-f]{6})" fill-rule="([a-z]+)" d="([^"]+)"/g);
  for (const [, fill = '', rule = '', d = ''] of paths) {
    const path = doc.createElementNS(ns, 'path');
    path.setAttribute('fill', fill);
    path.setAttribute('fill-rule', rule);
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// Line height of the drawn text.
const LINE = 1.25;

/**
 * `value` in Gabarito: one drawing per word, so lines still wrap, and the words
 * themselves unseen for screen readers. A word with a character that has no
 * outline stays in the system font.
 */
export function lettering(
  doc: Document,
  value: string,
  size: number,
  color: string,
  weight: 'bold' | 'regular' = 'bold',
): HTMLSpanElement {
  const ns = 'http://www.w3.org/2000/svg';
  const font = weight === 'bold' ? GLYPHS : REGULAR;
  const { unitsPerEm: em } = font;
  const glyphs: Record<string, (string | number)[]> = font.glyphs;
  const all = doc.createElement('span');
  const spoken = doc.createElement('span');
  const shown = doc.createElement('span');
  spoken.textContent = value;
  shown.setAttribute('aria-hidden', 'true');
  // Hit tests see through it, as through the drawings.
  css(all, { display: 'block', color, 'pointer-events': 'none' });
  css(spoken, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    'clip-path': 'inset(50%)',
  });
  css(shown, {
    display: 'block',
    'font-size': `${size}px`,
    'line-height': String(LINE),
  });
  // Each word carries Gabarito's space after it; a line may break between two.
  const space = Number(glyphs[' ']?.[0]);
  for (const word of value.split(' ')) {
    const chars = [...word].map((c) => glyphs[c]);
    if (!chars.every((g) => g !== undefined)) {
      shown.append(`${word} `);
      continue;
    }
    const svg = doc.createElementNS(ns, 'svg');
    let x = 0;
    for (const [advance, d] of chars) {
      const path = doc.createElementNS(ns, 'path');
      path.setAttribute('d', String(d));
      path.setAttribute('transform', `translate(${x})`);
      path.setAttribute('fill', 'currentColor');
      svg.append(path);
      x += Number(advance);
    }
    x += space;
    // As tall as the line, with the capitals (0.7 em) in its middle.
    svg.setAttribute('viewBox', `0 ${-(LINE / 2 + 0.35) * em} ${x} ${LINE * em}`);
    svg.setAttribute('width', String((x * size) / em));
    svg.setAttribute('height', String(size * LINE));
    css(svg, { display: 'inline-block', 'vertical-align': 'top', overflow: 'visible' });
    shown.append(svg);
  }
  all.append(spoken, shown);
  return all;
}

// A name can be long and a row cannot grow: each of its lines is cut short.
export function oneLine(text: HTMLSpanElement): HTMLSpanElement {
  css(text, { width: '100%' });
  css(text.lastElementChild as HTMLElement, {
    'white-space': 'nowrap',
    overflow: 'hidden',
    'text-overflow': 'ellipsis',
  });
  return text;
}

/**
 * Exactly as put: the host still a child of <html> and untouched, nothing
 * faded, the box the same place and size, and on top.
 */
export function drawnAsPut(
  doc: Document,
  host: HTMLElement,
  hostStyle: string | null,
  el: HTMLElement,
  box: Box,
): boolean {
  const html = native<HTMLElement>(Document.prototype, 'documentElement', doc);
  return (
    host.parentNode === html &&
    host.getAttribute('style') === hostStyle &&
    doc.defaultView?.getComputedStyle(html).opacity === '1' &&
    sameBox(el.getBoundingClientRect(), box) &&
    isVisible(el)
  );
}

function passwordFields(form: HTMLFormElement): HTMLInputElement[] {
  return getDetectableFields(form).filter(
    (el): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'password',
  );
}

/**
 * Draws a button beside each field background recognises, and keeps doing so
 * as forms are added or removed. Draws nothing while no vault exists.
 */
export function installInPageButtons(
  doc: Document,
  send: Send = (message) => browser.runtime.sendMessage(message),
): void {
  const view = doc.defaultView;
  if (!view) return;
  const origin = () => normalizeOrigin(doc.location.href);
  const tracked = new Map<HTMLElement, Tracked>();
  let host: HTMLElement | null = null;
  let shadow: ShadowRoot | null = null;
  let hostStyle: string | null = null;
  let menu: OpenMenu | null = null;
  let personas: PersonaRef[] = [];
  let frame = 0;
  let refreshes = 0;

  function root(): ShadowRoot {
    if (!host || !shadow) {
      // Not a custom element: a page that had defined its name would get the
      // closed root from attachInternals().
      host = doc.createElement('div');
      shadow = host.attachShadow({ mode: 'closed' });
      shadow.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).key === 'Escape') closeMenu();
      });
    }
    host.removeAttribute('style');
    css(host, {
      all: 'initial',
      display: 'block',
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      overflow: 'visible',
      'z-index': '2147483647',
    });
    hostStyle = host.getAttribute('style');
    if (!host.isConnected) doc.documentElement.append(host);
    return shadow;
  }

  function closeMenu(): void {
    menu?.el.remove();
    menu = null;
  }

  function forget(t: Tracked): void {
    if (menu?.owner === t) closeMenu();
    t.el.remove();
    tracked.delete(t.anchor);
    if (tracked.size === 0) host?.remove();
  }

  function locate(el: DetectableFieldElement): { formIndex: number; key: string } | null {
    const form = el.form;
    const formIndex = form ? Array.from(doc.forms).indexOf(form) : -1;
    if (!form || formIndex === -1) return null;
    const index = getDetectableFields(form).indexOf(el);
    return index === -1 ? null : { formIndex, key: keyOf(el, index) };
  }

  async function ask(formIndex?: number): Promise<GetInPageFieldsResponse | null> {
    const all = extractForms(doc);
    const forms = formIndex === undefined ? all : all.filter((f) => f.formIndex === formIndex);
    if (forms.length === 0) return { vault: 'missing', fields: [], personas: [] };
    const reply = await send({
      type: 'GET_IN_PAGE_FIELDS',
      payload: { origin: origin(), forms },
    }).catch(() => null);
    if (!reply?.ok) return null;
    const state = reply.data as GetInPageFieldsResponse;
    personas = state.personas;
    return state;
  }

  async function refresh(): Promise<void> {
    const run = ++refreshes;
    const state = await ask();
    if (run !== refreshes || !state) return;
    const wanted = new Map<HTMLElement, Tracked['kind']>();
    for (const { formIndex, key } of state.fields) {
      const form = doc.forms[formIndex];
      const el = form && getDetectableFields(form).find((f, i) => keyOf(f, i) === key);
      if (el) wanted.set(el, 'field');
      if (form) wanted.set(form, 'form');
    }
    // Generating needs nothing from the vault, but without one nothing is drawn.
    if (state.vault !== 'missing') {
      for (const form of Array.from(doc.forms)) {
        for (const el of passwordFields(form)) {
          if (takesNewPassword(el)) wanted.set(el, 'password');
        }
      }
    }
    for (const t of [...tracked.values()]) if (!wanted.has(t.anchor)) forget(t);
    for (const [el, kind] of wanted) if (!tracked.has(el)) track(el, kind);
  }

  function track(anchor: HTMLElement, kind: Tracked['kind']): void {
    const button = doc.createElement('button');
    button.type = 'button';
    const wide = kind === 'form';
    button.title = 'Identity Firewall';
    button.setAttribute(
      'aria-label',
      wide ? FORM_BUTTON_TEXT : 'Identity Firewall: choose what to fill',
    );
    if (!wide) button.setAttribute('aria-haspopup', 'menu');
    css(button, {
      ...TEXT,
      display: 'none',
      position: 'fixed',
      width: `${wide ? FORM_BUTTON_WIDTH : BUTTON_SIZE}px`,
      height: `${wide ? FORM_BUTTON_HEIGHT : BUTTON_SIZE}px`,
      margin: '0',
      padding: wide ? '2px 8px' : '0',
      border: '0',
      'border-radius': wide ? '9px' : '8px',
      background: WHITE,
      cursor: 'pointer',
      'align-items': 'center',
      'justify-content': 'center',
      gap: '6px',
      'white-space': 'nowrap',
    });
    const mark = drawing(doc, MARK);
    button.append(mark);
    if (wide) button.append(drawing(doc, LABEL));
    // The room left around it is the padding; follow() sizes both.
    else css(mark, { width: '72%', height: '72%' });
    const t: Tracked = { anchor, kind, el: button, box: null, since: performance.now() };
    button.addEventListener('click', (event) => void (wide ? onFormButton : onButton)(t, event));
    root().append(button);
    tracked.set(anchor, t);
    if (!frame) frame = view?.requestAnimationFrame(place) ?? 0;
  }

  function isDrawn({ el, box }: Watched): boolean {
    return !!box && !!host && drawnAsPut(doc, host, hostStyle, el, box);
  }

  function watch(w: Watched): void {
    if (!isDrawn(w)) w.since = performance.now();
  }

  // Drawn now, and in every frame looked at for long enough.
  function isSteady(w: Watched): boolean {
    return performance.now() - w.since >= STABLE_MS && isDrawn(w);
  }

  // Puts the button beside its field, or above its form, again; one that moves
  // closes its menu. A form's own properties can be shadowed by its fields, so
  // the anchor is only read through the prototypes.
  function follow(t: Tracked): void {
    if (!native<boolean>(Node.prototype, 'isConnected', t.anchor)) {
      forget(t);
      return;
    }
    const rect = Element.prototype.getBoundingClientRect.call(t.anchor);
    const rendered =
      rect.width > 0 &&
      rect.height > 0 &&
      Element.prototype.checkVisibility?.call(t.anchor, { visibilityProperty: true }) &&
      (t.kind === 'field' || rect.bottom > FORM_BUTTON_HEIGHT + GAP);
    const width = doc.documentElement.clientWidth;
    const box = rendered
      ? t.kind === 'form'
        ? formButtonBox(rect, width)
        : buttonBox(rect, width)
      : null;
    if (sameBox(box, t.box)) {
      watch(t);
      return;
    }
    t.box = box;
    t.since = performance.now();
    if (menu?.owner === t) closeMenu();
    if (box) {
      css(t.el, {
        display: 'flex',
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
    } else css(t.el, { display: 'none' });
  }

  function place(): void {
    frame = 0;
    if (tracked.size === 0) return;
    for (const t of [...tracked.values()]) follow(t);
    menu?.watched.forEach(watch);
    frame = view?.requestAnimationFrame(place) ?? 0;
  }

  // `title` names what the rows would fill; without it, only `lines`.
  function openMenu(t: Tracked, title: string | null, items: Item[], ...lines: string[]): void {
    closeMenu();
    if (!t.box || !view) return;
    const el = doc.createElement('div');
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'Identity Firewall');
    css(el, {
      ...TEXT,
      display: 'block',
      position: 'fixed',
      width: `${MENU_WIDTH}px`,
      margin: '0',
      padding: `${MENU_PADDING}px`,
      // No border: it would move the choices off the boxes they are checked against.
      border: '0',
      'border-radius': '14px',
      background: WHITE,
      'box-shadow': `0 0 0 1px ${TINT_HOVER}, 0 8px 24px rgba(20, 31, 77, 0.22)`,
    });
    // The mark and what this is about: the field's data, or our name.
    const heading = doc.createElement('p');
    css(heading, {
      ...TEXT,
      display: 'flex',
      'align-items': 'center',
      gap: '8px',
      height: `${HEADING_HEIGHT}px`,
      margin: '0',
      padding: '0 10px',
      overflow: 'hidden',
    });
    const mark = drawing(doc, MARK);
    css(mark, { width: '16px', height: '16px' });
    heading.append(mark, lettering(doc, title ?? 'Identity Firewall', 12, MUTED));
    el.append(heading);
    // The heading, then the choices: their boxes are known once the menu is placed.
    const watched: Watched[] = [];
    if (title !== null) {
      const named: Watched = { el: heading, box: null, since: 0 };
      watched.push(named);
      items.forEach(({ name, about, pick }) => {
        const item = doc.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.setAttribute('aria-label', name);
        item.setAttribute('aria-description', about);
        css(item, {
          ...TEXT,
          display: 'flex',
          'flex-direction': 'column',
          'align-items': 'flex-start',
          'justify-content': 'center',
          width: '100%',
          height: `${ITEM_HEIGHT}px`,
          margin: '0',
          padding: '0 8px',
          // Inside the item's box: the space between two rows.
          border: `2px solid ${WHITE}`,
          'border-radius': '10px',
          background: TINT,
          cursor: 'pointer',
        });
        item.append(
          oneLine(lettering(doc, name, 14, NAVY)),
          oneLine(lettering(doc, about, 11.5, MUTED, 'regular')),
        );
        item.addEventListener('mouseenter', () => css(item, { background: TINT_HOVER }));
        item.addEventListener('mouseleave', () => css(item, { background: TINT }));
        const drawn: Watched = { el: item, box: null, since: 0 };
        watched.push(drawn);
        item.addEventListener('click', (event) => {
          if (!event.isTrusted || menu?.owner !== t) return;
          follow(t);
          if (menu?.owner === t && [t, named, drawn].every(isSteady)) pick();
        });
        el.append(item);
      });
    }
    for (const line of lines) {
      const p = doc.createElement('p');
      p.setAttribute('role', 'status');
      css(p, { ...TEXT, display: 'block', margin: '0', padding: '0 10px 8px' });
      p.append(lettering(doc, line, 12.5, NAVY));
      el.append(p);
    }
    root().append(el);
    // In quirks mode the root element's height is the document's, not the window's.
    const html = doc.documentElement;
    const height = doc.compatMode === 'BackCompat' ? view.innerHeight : html.clientHeight;
    const at = menuOrigin(t.box, html.clientWidth, height, el.offsetHeight);
    css(el, { left: `${at.left}px`, top: `${at.top}px` });
    watched.forEach((w, i) => {
      w.box = i === 0 ? headingBox(at) : itemBox(at, i - 1);
      w.since = performance.now();
    });
    menu = { el, owner: t, watched };
    (el.querySelector('button') as HTMLButtonElement | null)?.focus();
  }

  async function onButton(t: Tracked, event: MouseEvent): Promise<void> {
    if (!event.isTrusted) return;
    follow(t);
    if (!isSteady(t)) return;
    if (menu?.owner === t) {
      closeMenu();
      return;
    }
    if (t.kind === 'password') {
      openMenu(t, PASSWORD_HEADING, [{ ...GENERATE_TEXT, pick: () => fillPassword(t) }]);
      return;
    }
    const at = locate(t.anchor as DetectableFieldElement);
    const state = at && (await ask(at.formIndex));
    if (!at || !state) return;
    if (state.vault === 'locked') {
      openMenu(t, null, [], LOCKED_TEXT);
      return;
    }
    const field = state.fields.find((f) => f.formIndex === at.formIndex && f.key === at.key);
    if (field) openFieldMenu(t, field);
    else void refresh();
  }

  // Made here and written here: it never leaves the page before the user sends it.
  function fillPassword(t: Tracked): void {
    closeMenu();
    const clicked = t.anchor as HTMLInputElement;
    const form = clicked.form;
    // The page may have changed the field since its button was drawn.
    const targets =
      form && takesNewPassword(clicked) ? newPasswordTargets(clicked, passwordFields(form)) : [];
    // A field with a shorter limit gets a password that fits every target.
    const limits = targets.map((el) => el.maxLength).filter((max) => max > 0);
    const value = generatePassword(Math.min(PASSWORD_LENGTH, ...limits));
    if (!fillNewPassword(clicked, targets, value)) openMenu(t, null, [], NOT_FILLED_TEXT);
  }

  // With an identity known, ID fills from it and names it; otherwise it asks which.
  function openFieldMenu(t: Tracked, field: InPageField): void {
    const items = field.choices.map((choice): Item => {
      if (choice !== 'persona') {
        return { ...CHOICE_TEXT[choice], pick: () => void fillField(t, field.data, choice) };
      }
      const known = personas.find((p) => p.id === field.personaId);
      if (!known) {
        const use = (id: string) => void fillField(t, field.data, choice, id);
        return { ...CHOICE_TEXT.persona, pick: () => pickPersona(t, field.name, use) };
      }
      return {
        name: CHOICE_TEXT.persona.name,
        about: known.name,
        pick: () => void fillField(t, field.data, choice, known.id),
      };
    });
    openMenu(t, field.name, items);
  }

  // One identity at a time, and a row that shows the next one.
  function pickPersona(t: Tracked, title: string, use: (id: string) => void, at = 0): void {
    const persona = personas[at % personas.length];
    openMenu(t, title, [
      persona
        ? { name: persona.name, about: PICK_ABOUT, pick: () => use(persona.id) }
        : { ...NO_PERSONA_TEXT, pick: closeMenu },
      { ...NEXT_TEXT, pick: () => pickPersona(t, title, use, at + 1) },
    ]);
  }

  // One click fills the whole form, so the protections are the button's own:
  // a real click, on a button that has stayed drawn in its place. Each field is
  // checked again by the page-side fill (ADR-020).
  async function onFormButton(t: Tracked, event: MouseEvent): Promise<void> {
    if (!event.isTrusted) return;
    follow(t);
    if (!isSteady(t)) return;
    if (menu?.owner === t) {
      closeMenu();
      return;
    }
    const formIndex = Array.from(doc.forms).indexOf(t.anchor as HTMLFormElement);
    const state = formIndex === -1 ? null : await ask(formIndex);
    if (!state) return;
    if (state.vault === 'locked') {
      openMenu(t, null, [], LOCKED_TEXT);
      return;
    }
    if (!state.fields.some((f) => f.formIndex === formIndex)) {
      void refresh();
      return;
    }
    await fillForm(t, formIndex);
  }

  // `personaId`: the identity the user picked for the fields answered with ID.
  async function fillForm(t: Tracked, formIndex: number, personaId?: string): Promise<void> {
    closeMenu();
    const form = extractForms(doc)[formIndex];
    // The page may have put another form at this index while background answered.
    if (doc.forms[formIndex] !== t.anchor || !form) {
      void refresh();
      return;
    }
    const settled = getDetectableFields(t.anchor as HTMLFormElement).map(isSettled);
    const fields = form.fields.map((field, i) => ({ ...field, settled: settled[i] }));
    const reply = await send({
      type: 'IN_PAGE_FILL_ALL',
      payload: { origin: origin(), form: { ...form, fields }, personaId },
    }).catch(() => null);
    if (!reply?.ok) {
      openMenu(t, null, [], reply?.error === 'VAULT_LOCKED' ? LOCKED_TEXT : NOT_FILLED_TEXT);
      return;
    }
    const done = reply.data as InPageFillAllResponse;
    if (done.choosePersona) {
      pickPersona(t, PICK_HEADING, (id) => void fillForm(t, formIndex, id));
      return;
    }
    openMenu(t, null, [], ...report(done));
  }

  async function fillField(
    t: Tracked,
    data: string,
    choice: InPageChoice,
    personaId?: string,
  ): Promise<void> {
    closeMenu();
    // Checked with the menu gone, which may have covered it.
    const at = locate(t.anchor as DetectableFieldElement);
    const form = at && extractForms(doc)[at.formIndex];
    if (!at || !form || !isVisible(t.anchor)) {
      openMenu(t, null, [], NOT_FILLED_TEXT);
      return;
    }
    const reply = await send({
      type: 'IN_PAGE_FILL',
      payload: { origin: origin(), form, key: at.key, data, choice, personaId },
    }).catch(() => null);
    if (!reply?.ok) {
      openMenu(t, null, [], reply?.error === 'VAULT_LOCKED' ? LOCKED_TEXT : NOT_FILLED_TEXT);
      return;
    }
    const { filled, aliasError } = reply.data as InPageFillResponse;
    if (!filled) openMenu(t, null, [], aliasError ? `No alias: ${aliasError}` : NOT_FILLED_TEXT);
  }

  doc.addEventListener(
    'pointerdown',
    (event) => {
      if (menu && event.isTrusted && event.target !== host) closeMenu();
    },
    true,
  );

  let pending: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver((records) => {
    const ours = records.every((r) =>
      [...r.addedNodes, ...r.removedNodes].every((node) => node === host),
    );
    if (ours || pending) return;
    pending = setTimeout(() => {
      pending = undefined;
      void refresh();
    }, REFRESH_MS);
  }).observe(doc.documentElement, { childList: true, subtree: true });
  // The vault may have been unlocked or created in the popup meanwhile.
  view.addEventListener('focus', () => void refresh());

  void refresh();
}
