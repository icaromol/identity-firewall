// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  asksCurrentPassword,
  newPasswordTargets,
  takesNewPassword,
} from '../../content/newPassword';

function passwords(html: string): HTMLInputElement[] {
  document.body.innerHTML = `<form>${html}</form>`;
  return [...document.querySelectorAll('input')];
}

const names = (fields: HTMLInputElement[]) => fields.map((field) => field.name);

describe('which fields a generated password goes into', () => {
  it('fills the password and its confirmation, from either one', () => {
    const fields = passwords(
      '<input type="password" name="password"><input type="password" name="password2">',
    );
    expect(names(newPasswordTargets(fields[0] as HTMLInputElement, fields))).toEqual([
      'password',
      'password2',
    ]);

    const labelled = passwords(
      '<input type="password" name="a"><label>Confirmar senha<input type="password" name="b"></label>',
    );
    expect(names(newPasswordTargets(labelled[1] as HTMLInputElement, labelled))).toEqual([
      'a',
      'b',
    ]);
  });

  it('never fills the current password or another secret', () => {
    const fields = passwords(
      '<input type="password" name="current_password"><input type="password" name="new">' +
        '<input type="password" name="confirm"><input type="password" name="cvv">',
    );
    expect(asksCurrentPassword(fields[0] as HTMLInputElement)).toBe(true);
    expect(names(newPasswordTargets(fields[1] as HTMLInputElement, fields))).toEqual([
      'new',
      'confirm',
    ]);
    expect(names(newPasswordTargets(fields[2] as HTMLInputElement, fields))).toEqual([
      'new',
      'confirm',
    ]);
  });

  it('offers nothing on a secret that is not a password', () => {
    const secrets = passwords(
      ['cvv', 'cvc', 'pin', 'codigo', 'verification_code']
        .map((name) => `<input type="password" name="${name}">`)
        .join(''),
    );
    expect(secrets.filter(takesNewPassword)).toEqual([]);
  });

  it('reads the autocomplete of the current password', () => {
    const [old] = passwords('<input type="password" name="p" autocomplete="current-password">');
    expect(asksCurrentPassword(old as HTMLInputElement)).toBe(true);
  });
});
