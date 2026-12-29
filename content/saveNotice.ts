// The notice in the top right corner after a login is sent (ADR-037): Save or
// Update, and Discard. A new login saves by itself after a few seconds on screen;
// a saved password is only replaced by a press on Update. Drawn
// in a closed shadow root like the field buttons, it never holds a value, and a
// click counts only when real, on a button that has stayed where it was put.
import { browser } from 'wxt/browser';
import MARK from '../brand/formmask-icon-inpage.svg?raw';
import type {
  ExtensionMessage,
  MessageResponse,
  ResolveSaveNoticeResponse,
  SaveNotice,
} from '../shared/messages';
import { css, drawing, drawnAsPut, lettering, oneLine, STABLE_MS } from './inPageButtons';
import { type Box, noticeBox, noticeButtonBox } from './inPageLayout';

// Counted only while the buttons are on screen.
export const AUTO_SAVE_MS = 8000;
const TICK_MS = 250;
const DONE_MS = 2500;
// The capture of the submit that led here may still be on its way.
const RECHECK_MS = 1500;
// How often a notice that waits for an unlock asks again.
export const POLL_MS = 2000;

export const NOTICE_TITLES = {
  save: 'Save this login?',
  update: 'Update this password?',
  locked: 'Login not saved yet',
} as const;
export const LOCKED_NOTICE = 'Unlock from the toolbar button to save it.';
export const HELD_NOTICE = {
  locked: 'Not discarded yet. Unlock, then Discard.',
  unlocked: 'Not discarded yet. Press Discard.',
} as const;
export const UPDATE_NOTICE = 'Nothing changes until you press Update.';
export const ALIAS_NOTICE = 'Discard also turns off the new e-mail alias.';
export const DONE_TEXT = {
  save: 'Login saved.',
  discard: 'Discarded.',
  aliasKept: 'Discarded. Turn the alias off on the Dashboard.',
  failed: 'Not done. Open the toolbar button.',
} as const;
export const countdownText = (seconds: number) => `Saves by itself in ${seconds} s.`;

const NAVY = '#141f4d';
const MUTED = '#4a5478';
const BLUE = '#2e5dc9';
const WHITE = '#ffffff';

type Send = (message: ExtensionMessage) => Promise<MessageResponse>;

export function installSaveNotice(
  doc: Document,
  send: Send = (message) => browser.runtime.sendMessage(message),
): { check: () => Promise<void> } {
  const view = doc.defaultView;
  let host: HTMLElement | null = null;
  let shown: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  // Puts the notice on screen back in the corner.
  let reposition: (() => void) | undefined;

  function close(): void {
    clearInterval(timer);
    reposition = undefined;
    host?.remove();
    host = null;
    shown = null;
  }

  function place(el: HTMLElement, box: Box): void {
    css(el, {
      position: 'fixed',
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: '0',
      'box-sizing': 'border-box',
    });
  }

  function show(notice: SaveNotice): void {
    close();
    if (!view) return;
    shown = notice.id;
    // Not a custom element, as for the field buttons (ADR-029).
    host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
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
    const hostStyle = host.getAttribute('style');
    const at = noticeBox(doc.documentElement.clientWidth);

    const card = doc.createElement('div');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'FormMask');
    place(card, at);
    css(card, {
      display: 'flex',
      'flex-direction': 'column',
      gap: '2px',
      padding: '12px',
      'border-radius': '14px',
      background: WHITE,
      'box-shadow': '0 0 0 1px #d9e2f8, 0 8px 24px rgba(20, 31, 77, 0.22)',
      overflow: 'hidden',
      'pointer-events': 'auto',
    });
    const heading = doc.createElement('div');
    css(heading, { display: 'flex', 'align-items': 'center', gap: '8px' });
    const mark = drawing(doc, MARK);
    css(mark, { width: '18px', height: '18px' });
    heading.append(mark, lettering(doc, NOTICE_TITLES[notice.action], 14, NAVY));
    const status = doc.createElement('div');
    status.setAttribute('role', 'status');
    const say = (text: string) => status.replaceChildren(lettering(doc, text, 12, NAVY, 'regular'));
    card.append(heading, oneLine(lettering(doc, notice.host, 12, MUTED, 'regular')), status);
    if (notice.alias) card.append(lettering(doc, ALIAS_NOTICE, 11, MUTED, 'regular'));
    root.append(card);

    const buttons: { el: HTMLButtonElement; index: number; box: Box; since: number }[] = [];
    const locked = notice.action === 'locked';
    // Nothing counts down on a login that cannot be saved, was to be discarded, or
    // would replace a saved password.
    const waits = locked || notice.held === true || notice.action === 'update';
    let resolving = false;
    const drawn = (b: { el: HTMLElement; box: Box }) =>
      !!host && drawnAsPut(doc, host, hostStyle, b.el, b.box);

    async function resolve(decision: 'save' | 'discard', auto = false): Promise<void> {
      clearInterval(timer);
      resolving = true;
      for (const { el } of buttons) el.remove();
      const reply = await send({
        type: 'RESOLVE_SAVE_NOTICE',
        payload: { id: notice.id, decision, ...(auto && { auto }) },
      }).catch(() => null);
      if (shown !== notice.id) return;
      if (!reply?.ok) {
        say(DONE_TEXT.failed);
      } else {
        const { done, aliasKept, locked, held } = reply.data as ResolveSaveNoticeResponse;
        if (locked) return show({ ...notice, action: 'locked', held: true });
        if (held) return show({ ...notice, held: true });
        // Answered somewhere else, or now an Update: ask what there is to show.
        if (!done) {
          close();
          return void check();
        }
        say(aliasKept ? DONE_TEXT.aliasKept : DONE_TEXT[decision]);
      }
      setTimeout(() => shown === notice.id && close(), DONE_MS);
    }

    function button(decision: 'save' | 'discard', text: string, index: number): void {
      const el = doc.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', text);
      const box = noticeButtonBox(at, index);
      place(el, box);
      const main = decision === 'save';
      css(el, {
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        padding: '0',
        border: main ? '0' : `1px solid ${BLUE}`,
        'border-radius': '9px',
        background: main ? BLUE : WHITE,
        cursor: 'pointer',
        'pointer-events': 'auto',
      });
      const label = lettering(doc, text, 13, main ? WHITE : BLUE);
      el.append(label);
      const entry = { el, index, box, since: performance.now() };
      el.addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        if (performance.now() - entry.since >= STABLE_MS && drawn(entry)) void resolve(decision);
      });
      buttons.push(entry);
      root.append(el);
    }

    if (notice.action !== 'locked') {
      button('save', notice.action === 'update' ? 'Update' : 'Save', 0);
    }
    button('discard', 'Discard', 1);
    doc.documentElement.append(host);
    reposition = () => {
      const next = noticeBox(doc.documentElement.clientWidth);
      place(card, next);
      for (const entry of buttons) {
        entry.box = noticeButtonBox(next, entry.index);
        place(entry.el, entry.box);
        entry.since = performance.now();
      }
    };

    let left = AUTO_SAVE_MS;
    let said = 0;
    const tell = () => {
      const seconds = Math.ceil(left / 1000);
      if (seconds !== said) say(countdownText(seconds));
      said = seconds;
    };
    if (notice.held) say(HELD_NOTICE[locked ? 'locked' : 'unlocked']);
    else if (locked) say(LOCKED_NOTICE);
    else if (notice.action === 'update') say(UPDATE_NOTICE);
    else tell();

    // Follows an unlock or a Discard in the popup, and closes once the popup has answered.
    const mine = host;
    let asked = 0;
    async function follow(): Promise<void> {
      const fresh = await ask(notice.id);
      if (fresh === undefined || host !== mine || resolving) return;
      if (!fresh) return close();
      const same = fresh.id === notice.id && fresh.action === notice.action;
      if (!same || fresh.held !== notice.held) show(fresh);
    }

    timer = setInterval(() => {
      // Hidden, covered or moved: the user cannot discard, so nothing counts.
      const seen = doc.visibilityState === 'visible' && buttons.every(drawn);
      for (const entry of buttons) if (!drawn(entry)) entry.since = performance.now();
      asked += TICK_MS;
      if (asked % POLL_MS === 0 && doc.visibilityState === 'visible') void follow();
      if (waits || !seen) return;
      left -= TICK_MS;
      if (left <= 0) void resolve('save', true);
      else tell();
    }, TICK_MS);
  }

  // Undefined when the question could not be asked.
  async function ask(id?: number): Promise<SaveNotice | null | undefined> {
    const message = {
      type: 'GET_SAVE_NOTICE' as const,
      ...(id !== undefined && { payload: { id } }),
    };
    const reply = await send(message).catch(() => null);
    return reply?.ok ? (reply.data as SaveNotice | null) : undefined;
  }

  async function check(): Promise<void> {
    const notice = await ask();
    if (notice && notice.id !== shown) show(notice);
  }

  void check();
  // A resize made by the page would keep the buttons unsettled, and the countdown would save.
  view?.addEventListener('resize', (event) => event.isTrusted && reposition?.());
  setTimeout(() => void check(), RECHECK_MS);
  view?.addEventListener('pageshow', (event) => {
    if (event.persisted) void check();
  });
  return { check };
}
