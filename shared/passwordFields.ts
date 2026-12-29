// What a password field's name, id or label says it takes (ADR-037).

export const CURRENT_PASSWORD = /current|old.?(pass|pwd|senha)|(pass|pwd|senha).?old|atual|antiga/i;
export const NEW_PASSWORD = /new|nov[ao](?![a-z])|nov[ao].?senha|senha.?nov[ao]/i;
export const CONFIRM_PASSWORD =
  /confirm|repeat|retype|re.?enter|verify|again|repita|repetir|novamente/i;
// Secret fields that are not the password.
export const OTHER_SECRET =
  /cvv|cvc|card|cart[aã]o|\bpin\b|code|c[oó]digo|security|answer|resposta/i;
