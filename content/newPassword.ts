// Which password fields a generated password goes into (ADR-037): the one that
// was clicked and its confirmation, never the current password.

import { CURRENT_PASSWORD, OTHER_SECRET } from '../shared/passwordFields';

const CONFIRM = /confirm|repeat|retype|re.?enter|verify|again|repita|repetir|novamente/i;

function describe(el: HTMLInputElement): string {
  const labels = Array.from(el.labels ?? [], (label) => label.textContent ?? '');
  return [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), ...labels].join(' ');
}

/** A field asking for the password the user already has gets no generator. */
export function asksCurrentPassword(el: HTMLInputElement): boolean {
  return el.autocomplete.includes('current-password') || CURRENT_PASSWORD.test(describe(el));
}

/** Neither the current password nor another secret, such as a card's code. */
export function takesNewPassword(el: HTMLInputElement): boolean {
  return !asksCurrentPassword(el) && !OTHER_SECRET.test(describe(el));
}

export function newPasswordTargets(
  clicked: HTMLInputElement,
  passwords: HTMLInputElement[],
): HTMLInputElement[] {
  const at = passwords.indexOf(clicked);
  // The field right after is the confirmation; a later one has to say so.
  const after = passwords
    .slice(at + 1)
    .filter((el, i) => takesNewPassword(el) && (i === 0 || CONFIRM.test(describe(el))));
  // Clicking the confirmation fills the field it confirms.
  const before = CONFIRM.test(describe(clicked)) ? passwords[at - 1] : undefined;
  return [...(before && takesNewPassword(before) ? [before] : []), clicked, ...after];
}
