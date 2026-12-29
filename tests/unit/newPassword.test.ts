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

  it('reads the label named by aria-labelledby', () => {
    const [old] = passwords(
      '<span id="l">Senha atual</span><input type="password" name="p" aria-labelledby="l">',
    );
    expect(takesNewPassword(old as HTMLInputElement)).toBe(false);
  });

  it('offers nothing on a one-time code', () => {
    const [otp] = passwords('<input type="password" name="p" autocomplete="one-time-code">');
    expect(takesNewPassword(otp as HTMLInputElement)).toBe(false);
  });

  it.each(['otp', 'user_otp', 'token', '2fa', 'mfa_value'])('offers nothing on "%s"', (name) => {
    const [code] = passwords(`<input type="password" name="${name}">`);
    expect(takesNewPassword(code as HTMLInputElement)).toBe(false);
  });

  it('offers nothing on a card secret told by autocomplete alone', () => {
    const [cvv] = passwords('<input type="password" name="p" autocomplete="cc-csc">');
    expect(takesNewPassword(cvv as HTMLInputElement)).toBe(false);
  });

  it('knows a numbered pair from its second field, and leaves an unmarked old one', () => {
    for (const [first, second] of [
      ['password', 'password2'],
      ['password1', 'password2'],
      ['pwd', 'pwd_2'],
    ]) {
      const pair = passwords(
        `<input type="password" name="${first}"><input type="password" name="${second}">`,
      );
      expect(names(newPasswordTargets(pair[1] as HTMLInputElement, pair))).toEqual([first, second]);
    }
    const change = passwords(
      '<input type="password" name="password"><input type="password" name="new_password">',
    );
    expect(names(newPasswordTargets(change[1] as HTMLInputElement, change))).toEqual([
      'new_password',
    ]);
  });

  const password = (name: string, label = '', autocomplete = '') =>
    `<label>${label}<input type="password" name="${name}" autocomplete="${autocomplete}"></label>`;
  const filled = (html: string) => {
    const fields = passwords(html);
    return names(newPasswordTargets(fields[1] as HTMLInputElement, fields));
  };

  it.each([
    [
      'a label saying new',
      password('password', 'Password') + password('password2', 'New password'),
    ],
    [
      'a new password and its confirmation',
      password('password', 'Senha') +
        password('password2', 'Nova senha') +
        password('password3', 'Confirmar'),
    ],
    ['a third field', password('password') + password('password2') + password('password3')],
    ['an autocomplete of new', password('password') + password('password2', '', 'new-password')],
  ])('leaves the numbered field before the new one, with %s', (_, html) => {
    expect(filled(html)).not.toContain('password');
    expect(filled(html)[0]).toBe('password2');
  });

  it('still pairs a sign-up that only says the second one is again', () => {
    const html = password('password', 'Password') + password('password2', 'Password again');
    expect(filled(html)).toEqual(['password', 'password2']);
  });
});
