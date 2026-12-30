import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { newPasswordFieldIndexes } from '../../background/firewall/loginDetector';
import { handleFormSubmitted } from '../../background/formDetection/handler';
import { setAppSettings } from '../../background/settings/storage';
import { getPendingCredential } from '../../background/vault/credentials/pendingCapture';
import { createRootIdentity } from '../../background/vault/setup';
import { clearCachedUnlockKey } from '../../background/vault/storage';
import type { DetectedField, SubmittedField } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';

const ORIGIN = normalizeOrigin('https://example.com');
const ctx = { sender: { tab: { id: 7 }, frameId: 0 } as never };

const input = (name: string, type: string, extra: Partial<DetectedField> = {}): DetectedField => ({
  tagName: 'input',
  type,
  name,
  id: null,
  required: true,
  autocomplete: null,
  ...extra,
});
const password = (name: string, extra: Partial<DetectedField> = {}) =>
  input(name, 'password', extra);

describe('the new password of a sign-up with a confirmation field', () => {
  it('is both fields of a password and its confirmation, with no autocomplete', () => {
    expect(
      newPasswordFieldIndexes([password('password'), password('password_confirmation')]),
    ).toEqual([0, 1]);
    expect(
      newPasswordFieldIndexes([
        input('email', 'email'),
        password('pwd'),
        password('pwd2', { label: 'Repeat password' }),
      ]),
    ).toEqual([1, 2]);
  });

  it.each([
    ['a single password field', [password('password')]],
    ['a single confirmation field', [password('password_confirmation')]],
    ['two password fields without any confirmation', [password('password'), password('pin2')]],
    [
      'three, one a confirmation, none saying which is current',
      [password('p0'), password('p1'), password('password_confirmation')],
    ],
  ])('is not recognised for %s', (_name, fields) => {
    expect(newPasswordFieldIndexes(fields)).toEqual([]);
  });

  it('keeps the present result when a field says it is current', () => {
    expect(
      newPasswordFieldIndexes([
        password('current_password'),
        password('p1'),
        password('password_confirmation'),
      ]),
    ).toEqual([1, 2]);
    expect(
      newPasswordFieldIndexes([password('current_password'), password('password_confirmation')]),
    ).toEqual([1]);
  });
});

describe('a login sent while the vault is locked, after such a sign-up', () => {
  const field = (name: string, type: string, value: string, autocomplete: string | null = null) =>
    ({ ...input(name, type, { autocomplete }), value }) as SubmittedField;
  const send = (fields: SubmittedField[], at: number) =>
    handleFormSubmitted(
      { type: 'FORM_SUBMITTED', payload: { origin: ORIGIN, formIndex: 0, at, fields } },
      ctx,
    );

  beforeEach(async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });
    await createRootIdentity('correct horse battery staple');
  });

  it('does not replace the sign-up password waiting to be saved', async () => {
    await send(
      [
        field('email', 'email', 'a@b.co'),
        field('password', 'password', 'GENERATED'),
        field('password_confirmation', 'password', 'GENERATED'),
      ],
      1,
    );
    await clearCachedUnlockKey();

    expect(
      await send(
        [
          field('email', 'email', 'a@b.co', 'username'),
          field('password', 'password', 'OTHER', 'current-password'),
        ],
        2,
      ),
    ).toEqual({ captured: false });
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
  });

  // A form that switches between login and sign-up sends the hidden confirmation as it was left:
  // empty, or with what the sign-up typed there.
  const toggled = (typed: string, confirmation: string) => [
    field('email', 'email', 'a@b.co'),
    field('password', 'password', typed),
    field('password_confirmation', 'password', confirmation),
  ];

  describe.each([
    ['empty', ''],
    ['with an old, different value', 'GENERATED'],
  ])('with the confirmation %s', (_state, confirmation) => {
    it.each([
      [
        'a marked sign-up',
        [field('email', 'email', 'a@b.co'), field('p', 'password', 'GENERATED', 'new-password')],
      ],
      ['a sign-up in that same form', toggled('GENERATED', 'GENERATED')],
    ])('keeps the password of %s', async (_name, signup) => {
      await send(signup, 1);
      await clearCachedUnlockKey();

      expect(await send(toggled('OTHER', confirmation), 2)).toEqual({ captured: false });
      expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
    });

    it('does not take the login for a new password', async () => {
      await send(toggled('OTHER', confirmation), 1);

      expect((await getPendingCredential(ORIGIN))?.password).toBe('OTHER');
      expect((await getPendingCredential(ORIGIN))?.newPassword).toBeUndefined();
    });
  });
});
