// The small button beside each recognised field and its menu of choices
// (ADR-029). Everything is drawn in a closed shadow root, so the page's CSS
// does not reach it and the page's scripts cannot read or click it. The menu
// never holds a value: a choice asks background, which checks this tab and
// origin and sends the one chosen value back through AUTOFILL_FIELDS.

import { browser } from 'wxt/browser';
import { getFieldKey } from '../shared/fieldKey';
import type {
  ExtensionMessage,
  GetInPageFieldsResponse,
  InPageChoice,
  InPageFillResponse,
  MessageResponse,
} from '../shared/messages';
import { normalizeOrigin } from '../shared/origin';
import { type DetectableFieldElement, extractForms, getDetectableFields } from './formDetection';
import {
  type Box,
  BUTTON_SIZE,
  buttonBox,
  ITEM_HEIGHT,
  MENU_PADDING,
  MENU_WIDTH,
  menuOrigin,
} from './inPageLayout';
import { isVisible } from './visibility';

// A click on a button or menu that appeared or moved more recently than this
// is ignored: the page may have slid it under the pointer.
export const STABLE_MS = 500;
const REFRESH_MS = 500;

const LABELS: Record<InPageChoice, string> = { real: 'Real', alias: 'Alias', synthetic: 'Fake' };
export const LOCKED_TEXT =
  'Identity Firewall is locked. Unlock it from the toolbar button, then click here again.';
const NOT_FILLED_TEXT = 'Nothing was filled: the field is hidden or covered, or the page changed.';
// Lucide's shield-check.
const ICON_PATHS = [
  'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
  'm9 12 2 2 4-4',
];
const TEXT = {
  'font-family': 'system-ui, sans-serif',
  'font-size': '13px',
  'font-weight': '400',
  'line-height': '1.3',
  color: '#1f2937',
  'text-align': 'left',
  'letter-spacing': 'normal',
  'text-transform': 'none',
  'box-sizing': 'border-box',
  'pointer-events': 'auto',
  visibility: 'visible',
  opacity: '1',
};

type Send = (message: ExtensionMessage) => Promise<MessageResponse>;

interface Tracked {
  field: DetectableFieldElement;
  button: HTMLButtonElement;
  // Where the button was put; null while its field is not rendered.
  box: Box | null;
  movedAt: number;
}

interface OpenMenu {
  el: HTMLDivElement;
  owner: Tracked;
  openedAt: number;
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
  return Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5;
}

function icon(doc: Document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  for (const [name, value] of Object.entries({
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'none',
    stroke: '#4338ca',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })) {
    svg.setAttribute(name, value);
  }
  // Hit tests see through it, so the button itself is what is on top.
  css(svg, { display: 'block', 'pointer-events': 'none' });
  for (const d of ICON_PATHS) {
    const path = doc.createElementNS(ns, 'path');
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
  const tracked = new Map<DetectableFieldElement, Tracked>();
  let host: HTMLElement | null = null;
  let shadow: ShadowRoot | null = null;
  let menu: OpenMenu | null = null;
  let frame = 0;
  let refreshes = 0;

  function root(): ShadowRoot {
    if (!host || !shadow) {
      host = doc.createElement('identity-firewall');
      shadow = host.attachShadow({ mode: 'closed' });
      shadow.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).key === 'Escape') closeMenu();
      });
    }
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
    if (!host.isConnected) doc.documentElement.append(host);
    return shadow;
  }

  function closeMenu(): void {
    menu?.el.remove();
    menu = null;
  }

  function forget(t: Tracked): void {
    if (menu?.owner === t) closeMenu();
    t.button.remove();
    tracked.delete(t.field);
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
    const wanted = new Set<DetectableFieldElement>();
    for (const { formIndex, key } of state.fields) {
      const form = doc.forms[formIndex];
      const el = form && getDetectableFields(form).find((f, i) => keyOf(f, i) === key);
      if (el) wanted.add(el);
    }
    for (const t of [...tracked.values()]) if (!wanted.has(t.field)) forget(t);
    for (const el of wanted) if (!tracked.has(el)) track(el);
  }

  function track(field: DetectableFieldElement): void {
    const button = doc.createElement('button');
    button.type = 'button';
    button.title = 'Identity Firewall';
    button.setAttribute('aria-label', 'Identity Firewall: choose what to fill');
    button.setAttribute('aria-haspopup', 'menu');
    css(button, {
      ...TEXT,
      display: 'none',
      position: 'fixed',
      width: `${BUTTON_SIZE}px`,
      height: `${BUTTON_SIZE}px`,
      margin: '0',
      padding: '2px',
      border: '1px solid #a5b4fc',
      'border-radius': '6px',
      background: '#eef2ff',
      cursor: 'pointer',
      'align-items': 'center',
      'justify-content': 'center',
    });
    button.append(icon(doc));
    const t: Tracked = { field, button, box: null, movedAt: performance.now() };
    button.addEventListener('click', (event) => void onButton(t, event));
    root().append(button);
    tracked.set(field, t);
    if (!frame) frame = view?.requestAnimationFrame(place) ?? 0;
  }

  // Puts the button beside its field again; one that moves closes its menu.
  function follow(t: Tracked): void {
    if (!t.field.isConnected) {
      forget(t);
      return;
    }
    const rect = t.field.getBoundingClientRect();
    const rendered =
      rect.width > 0 && rect.height > 0 && t.field.checkVisibility?.({ visibilityProperty: true });
    const box = rendered ? buttonBox(rect, doc.documentElement.clientWidth) : null;
    if (sameBox(box, t.box)) return;
    t.box = box;
    t.movedAt = performance.now();
    if (menu?.owner === t) closeMenu();
    if (box) css(t.button, { display: 'flex', left: `${box.left}px`, top: `${box.top}px` });
    else css(t.button, { display: 'none' });
  }

  function place(): void {
    frame = 0;
    if (tracked.size === 0) return;
    for (const t of [...tracked.values()]) follow(t);
    frame = view?.requestAnimationFrame(place) ?? 0;
  }

  // The button where it was put, there long enough, and `el` really on top.
  // Measured now: the page may have moved the field since the last frame.
  function isSteady(t: Tracked, el: HTMLElement): boolean {
    follow(t);
    if (!t.box || performance.now() - t.movedAt < STABLE_MS) return false;
    const actual = t.button.getBoundingClientRect();
    return sameBox(actual, t.box) && isVisible(t.button) && isVisible(el);
  }

  function openMenu(t: Tracked, choices: InPageChoice[], text?: string): void {
    closeMenu();
    if (!t.box) return;
    const at = menuOrigin(t.box, doc.documentElement.clientWidth);
    const el = doc.createElement('div');
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'Identity Firewall');
    css(el, {
      ...TEXT,
      display: 'block',
      position: 'fixed',
      left: `${at.left}px`,
      top: `${at.top}px`,
      width: `${MENU_WIDTH}px`,
      margin: '0',
      padding: `${MENU_PADDING}px`,
      border: '1px solid #d1d5db',
      'border-radius': '8px',
      background: '#ffffff',
      'box-shadow': '0 4px 12px rgba(0, 0, 0, 0.15)',
    });
    for (const choice of choices) {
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
      item.addEventListener('mouseenter', () => css(item, { background: '#eef2ff' }));
      item.addEventListener('mouseleave', () => css(item, { background: 'transparent' }));
      item.addEventListener('click', (event) => void onChoice(t, choice, item, event));
      el.append(item);
    }
    if (text) {
      const p = doc.createElement('p');
      p.setAttribute('role', 'status');
      p.textContent = text;
      css(p, { ...TEXT, display: 'block', margin: '0', padding: '4px 8px' });
      el.append(p);
    }
    root().append(el);
    menu = { el, owner: t, openedAt: performance.now() };
    (el.querySelector('button') as HTMLButtonElement | null)?.focus();
  }

  async function onButton(t: Tracked, event: MouseEvent): Promise<void> {
    if (!event.isTrusted || !isSteady(t, t.button)) return;
    if (menu?.owner === t) {
      closeMenu();
      return;
    }
    const at = locate(t.field);
    const state = at && (await ask(at.formIndex));
    if (!at || !state) return;
    if (state.vault === 'locked') {
      openMenu(t, [], LOCKED_TEXT);
      return;
    }
    const field = state.fields.find((f) => f.formIndex === at.formIndex && f.key === at.key);
    if (field) openMenu(t, field.choices);
    else void refresh();
  }

  async function onChoice(
    t: Tracked,
    choice: InPageChoice,
    item: HTMLElement,
    event: MouseEvent,
  ): Promise<void> {
    if (!event.isTrusted || menu?.owner !== t) return;
    if (performance.now() - menu.openedAt < STABLE_MS || !isSteady(t, item)) return;
    closeMenu();
    // Checked with the menu gone, which may have covered it.
    const at = locate(t.field);
    const form = at && extractForms(doc)[at.formIndex];
    if (!at || !form || !isVisible(t.field)) {
      openMenu(t, [], NOT_FILLED_TEXT);
      return;
    }
    const reply = await send({
      type: 'IN_PAGE_FILL',
      payload: { origin: origin(), form, key: at.key, choice },
    }).catch(() => null);
    if (!reply?.ok) {
      openMenu(t, [], reply?.error === 'VAULT_LOCKED' ? LOCKED_TEXT : NOT_FILLED_TEXT);
      return;
    }
    const { filled, aliasError } = reply.data as InPageFillResponse;
    if (!filled) openMenu(t, [], aliasError ? `No alias: ${aliasError}` : NOT_FILLED_TEXT);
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
