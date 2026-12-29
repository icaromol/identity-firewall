// Which password fields a generated password goes into (ADR-037): the one that
// was clicked and its confirmation, never the current password.

import {
  CONFIRM_PASSWORD,
  CURRENT_PASSWORD,
  isCodeOrCard,
  NEW_PASSWORD,
  OTHER_SECRET,
} from '../shared/passwordFields';

function describe(el: HTMLInputElement): string {
  const labels = Array.from(el.labels ?? [], (label) => label.textContent ?? '');
  const labelledBy = (el.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => Document.prototype.getElementById.call(el.ownerDocument, id)?.textContent ?? '');
  return [
    el.name,
    el.id,
    el.placeholder,
    el.getAttribute('aria-label'),
    ...labels,
    ...labelledBy,
  ].join(' ');
}

/** A field asking for the password the user already has gets no generator. */
export function asksCurrentPassword(el: HTMLInputElement): boolean {
  return el.autocomplete.includes('current-password') || CURRENT_PASSWORD.test(describe(el));
}

/** Neither the current password nor another secret, such as a card's or a one-time code. */
export function takesNewPassword(el: HTMLInputElement): boolean {
  const text = describe(el);
  if (isCodeOrCard(el.getAttribute('autocomplete'), text)) return false;
  return !asksCurrentPassword(el) && !OTHER_SECRET.test(text);
}

function saysNewPassword(el: HTMLInputElement): boolean {
  return el.autocomplete.includes('new-password') || NEW_PASSWORD.test(describe(el));
}

// "password2" after "password" or "password1", by name or by id.
function numberedPair(first: HTMLInputElement, second: HTMLInputElement): boolean {
  return (['name', 'id'] as const).some((key) => {
    const base = /^(.*?)[_-]?2$/.exec(second[key])?.[1];
    if (!base || !first[key].startsWith(base)) return false;
    return /^([_-]?1)?$/.test(first[key].slice(base.length));
  });
}

export function newPasswordTargets(
  clicked: HTMLInputElement,
  passwords: HTMLInputElement[],
): HTMLInputElement[] {
  const at = passwords.indexOf(clicked);
  // The field right after is the confirmation; a later one has to say so.
  const after = passwords
    .slice(at + 1)
    .filter((el, i) => takesNewPassword(el) && (i === 0 || CONFIRM_PASSWORD.test(describe(el))));
  // Clicking the confirmation fills the field it confirms.
  const previous = passwords[at - 1];
  // A numbered pair is not one when the second field may be the new password of a change.
  const confirms =
    previous &&
    (CONFIRM_PASSWORD.test(describe(clicked)) ||
      (numberedPair(previous, clicked) &&
        !(saysNewPassword(clicked) && !saysNewPassword(previous)) &&
        !passwords.slice(at + 1).some(takesNewPassword)));
  const before = confirms ? previous : undefined;
  return [...(before && takesNewPassword(before) ? [before] : []), clicked, ...after];
}
