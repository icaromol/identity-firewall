// What a password field's name, id or label says it takes (ADR-037).

export const CURRENT_PASSWORD = /current|old.?(pass|pwd|senha)|(pass|pwd|senha).?old|atual|antiga/i;
export const NEW_PASSWORD = /new|nov[ao](?![a-z])|nov[ao].?senha|senha.?nov[ao]/i;
export const CONFIRM_PASSWORD =
  /confirm|repeat|retype|re.?enter|verify|again|repita|repetir|novamente/i;
// A one-time code or a card's secret: never a password, even on its own.
const CODE_OR_CARD = /otp(?!ass)|one.?time|token|2fa|mfa|cvv|cvc|card|cart[aã]o/i;
const CODE_OR_CARD_AUTOCOMPLETE = /(^|\s)(one-time-code|cc-\S+)(\s|$)/i;
// Secret fields that are not the password. A PIN or a passcode may still be one, when it is all
// a form asks for.
export const OTHER_SECRET = new RegExp(
  `${CODE_OR_CARD.source}|\\bpin\\b|code|c[oó]digo|security|answer|resposta`,
  'i',
);

export function isCodeOrCard(autocomplete: string | null, description: string): boolean {
  const tokens = autocomplete ?? '';
  if (CODE_OR_CARD_AUTOCOMPLETE.test(tokens)) return true;
  // "login-card-password" marked current-password is the password.
  return !/(^|\s)current-password(\s|$)/i.test(tokens) && CODE_OR_CARD.test(description);
}
