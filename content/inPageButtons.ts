// The small button beside each recognised field and its menu of choices
// (ADR-029). Everything is drawn in a closed shadow root, so the page's CSS
// does not reach it and the page's scripts cannot read or click it. The menu
// never holds a value: a choice asks background, which checks this tab and
// origin and sends the one chosen value back through AUTOFILL_FIELDS. Real
// data is never offered or written from here: that is the popup's.

import { browser } from 'wxt/browser';
// Inlined as text: the page is offered no extension resource to load.
import MARK from '../brand/identity-firewall-icon-16.svg?raw';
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
import { isVisible, native } from './visibility';

// A button or menu counts clicks only once it has been drawn where it was put
// for this long: the page may have just slid or uncovered it under the pointer.
export const STABLE_MS = 500;
const REFRESH_MS = 500;

const LABELS: Record<InPageChoice, string> = { alias: 'Alias', synthetic: 'Fake' };
export const LOCKED_TEXT =
  'Identity Firewall is locked. Unlock it from the toolbar button, then click here again.';
export const FORM_BUTTON_TEXT = 'Fill with ID Firewall';
// The menu of a field with no choice here, whether or not a value is saved.
export const USE_ICON_TEXT = 'To fill real data, use the Identity Firewall toolbar button.';
const NOT_FILLED_TEXT = 'Nothing was filled: the field is hidden or covered, or the page changed.';
// The fills and outlines of the 16px mark in brand/.
const MARK_PATHS = [
  ...MARK.matchAll(/<path fill="(#[0-9a-f]{6})" fill-rule="evenodd" d="([^"]+)"/g),
];
const TEXT = {
  'font-family': 'system-ui, sans-serif',
  'font-size': '13px',
  'font-weight': '400',
  'line-height': '1.3',
  color: '#141f4d',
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

// A button beside a field (opens its menu) or at the top of a form (fills it).
interface Tracked extends Watched {
  anchor: HTMLElement;
  kind: 'field' | 'form';
}

interface OpenMenu {
  el: HTMLDivElement;
  owner: Tracked;
  // The heading and the choices.
  watched: Watched[];
}

// Inline and !important: no page rule can win, and no style-src policy applies.
function css(el: ElementCSSInlineStyle, props: Record<string, string>): void {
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

export function icon(doc: Document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  for (const [name, value] of Object.entries({
    viewBox: '0 0 1024 1024',
    width: '16',
    height: '16',
    'aria-hidden': 'true',
  })) {
    svg.setAttribute(name, value);
  }
  // Hit tests see through it, so the button itself is what is on top.
  css(svg, { display: 'block', 'pointer-events': 'none' });
  for (const [, fill = '', d = ''] of MARK_PATHS) {
    const path = doc.createElementNS(ns, 'path');
    path.setAttribute('fill', fill);
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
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
    if (forms.length === 0) return { vault: 'missing', fields: [] };
    const reply = await send({
      type: 'GET_IN_PAGE_FIELDS',
      payload: { origin: origin(), forms },
    }).catch(() => null);
    return reply?.ok ? (reply.data as GetInPageFieldsResponse) : null;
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
      padding: wide ? '2px 8px' : '2px',
      border: '1px solid #2e5dc9',
      'border-radius': '6px',
      background: '#ffffff',
      cursor: 'pointer',
      'align-items': 'center',
      'justify-content': 'center',
      gap: '6px',
      'white-space': 'nowrap',
    });
    button.append(icon(doc));
    if (wide) button.append(doc.createTextNode(FORM_BUTTON_TEXT));
    const t: Tracked = { anchor, kind, el: button, box: null, since: performance.now() };
    button.addEventListener('click', (event) => void (wide ? onFormButton : onButton)(t, event));
    root().append(button);
    tracked.set(anchor, t);
    if (!frame) frame = view?.requestAnimationFrame(place) ?? 0;
  }

  // Exactly as put: the host still a child of <html> and untouched, nothing
  // faded, the box the same place and size, and on top.
  function isDrawn({ el, box }: Watched): boolean {
    const html = native<HTMLElement>(Document.prototype, 'documentElement', doc);
    return (
      !!box &&
      host?.parentNode === html &&
      host.getAttribute('style') === hostStyle &&
      view?.getComputedStyle(html).opacity === '1' &&
      sameBox(el.getBoundingClientRect(), box) &&
      isVisible(el)
    );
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
    if (box) css(t.el, { display: 'flex', left: `${box.left}px`, top: `${box.top}px` });
    else css(t.el, { display: 'none' });
  }

  function place(): void {
    frame = 0;
    if (tracked.size === 0) return;
    for (const t of [...tracked.values()]) follow(t);
    menu?.watched.forEach(watch);
    frame = view?.requestAnimationFrame(place) ?? 0;
  }

  // `field` names the data and lists its choices; without it, only `lines`.
  function openMenu(t: Tracked, field: InPageField | null, ...lines: string[]): void {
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
      'border-radius': '8px',
      background: '#ffffff',
      'box-shadow': '0 0 0 1px #d1d5db, 0 4px 12px rgba(0, 0, 0, 0.15)',
    });
    // The heading, then the choices: their boxes are known once the menu is placed.
    const watched: Watched[] = [];
    if (field) {
      const heading = doc.createElement('p');
      heading.textContent = field.name;
      css(heading, {
        ...TEXT,
        display: 'block',
        height: `${HEADING_HEIGHT}px`,
        margin: '0',
        padding: '2px 8px',
        overflow: 'hidden',
        'overflow-wrap': 'anywhere',
        'font-weight': '600',
      });
      el.append(heading);
      const named: Watched = { el: heading, box: null, since: 0 };
      watched.push(named);
      field.choices.forEach((choice) => {
        const item = doc.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.textContent = LABELS[choice];
        css(item, {
          ...TEXT,
          display: 'block',
          width: '100%',
          height: `${ITEM_HEIGHT}px`,
          margin: '0',
          padding: '0 8px',
          border: '0',
          'border-radius': '4px',
          background: 'transparent',
          cursor: 'pointer',
        });
        item.addEventListener('mouseenter', () => css(item, { background: '#eaeffa' }));
        item.addEventListener('mouseleave', () => css(item, { background: 'transparent' }));
        const drawn: Watched = { el: item, box: null, since: 0 };
        watched.push(drawn);
        item.addEventListener(
          'click',
          (event) => void onChoice(t, field.data, choice, [named, drawn], event),
        );
        el.append(item);
      });
    }
    for (const text of lines) {
      const p = doc.createElement('p');
      p.setAttribute('role', 'status');
      p.textContent = text;
      css(p, { ...TEXT, display: 'block', margin: '0', padding: '4px 8px' });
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
    const at = locate(t.anchor as DetectableFieldElement);
    const state = at && (await ask(at.formIndex));
    if (!at || !state) return;
    if (state.vault === 'locked') {
      openMenu(t, null, LOCKED_TEXT);
      return;
    }
    const field = state.fields.find((f) => f.formIndex === at.formIndex && f.key === at.key);
    if (field) openMenu(t, field, ...(field.choices.length > 0 ? [] : [USE_ICON_TEXT]));
    else void refresh();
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
      openMenu(t, null, LOCKED_TEXT);
      return;
    }
    const form = extractForms(doc)[formIndex];
    // The page may have put another form at this index while background answered.
    if (
      doc.forms[formIndex] !== t.anchor ||
      !form ||
      !state.fields.some((f) => f.formIndex === formIndex)
    ) {
      void refresh();
      return;
    }
    const settled = getDetectableFields(t.anchor as HTMLFormElement).map(isSettled);
    const fields = form.fields.map((field, i) => ({ ...field, settled: settled[i] }));
    const reply = await send({
      type: 'IN_PAGE_FILL_ALL',
      payload: { origin: origin(), form: { ...form, fields } },
    }).catch(() => null);
    if (!reply?.ok) {
      openMenu(t, null, reply?.error === 'VAULT_LOCKED' ? LOCKED_TEXT : NOT_FILLED_TEXT);
      return;
    }
    openMenu(t, null, ...report(reply.data as InPageFillAllResponse));
  }

  async function onChoice(
    t: Tracked,
    data: string,
    choice: InPageChoice,
    shown: Watched[],
    event: MouseEvent,
  ): Promise<void> {
    if (!event.isTrusted || menu?.owner !== t) return;
    follow(t);
    if (menu?.owner !== t || ![t, ...shown].every(isSteady)) return;
    closeMenu();
    // Checked with the menu gone, which may have covered it.
    const at = locate(t.anchor as DetectableFieldElement);
    const form = at && extractForms(doc)[at.formIndex];
    if (!at || !form || !isVisible(t.anchor)) {
      openMenu(t, null, NOT_FILLED_TEXT);
      return;
    }
    const reply = await send({
      type: 'IN_PAGE_FILL',
      payload: { origin: origin(), form, key: at.key, data, choice },
    }).catch(() => null);
    if (!reply?.ok) {
      openMenu(t, null, reply?.error === 'VAULT_LOCKED' ? LOCKED_TEXT : NOT_FILLED_TEXT);
      return;
    }
    const { filled, aliasError } = reply.data as InPageFillResponse;
    if (!filled) openMenu(t, null, aliasError ? `No alias: ${aliasError}` : NOT_FILLED_TEXT);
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
