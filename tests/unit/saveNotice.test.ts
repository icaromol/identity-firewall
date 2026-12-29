import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  forgetNewAlias,
  isNewAlias,
  NEW_ALIAS_TTL_MS,
  rememberNewAlias,
} from '../../background/alias/newAliases';
import * as aliases from '../../background/alias/storage';
import { handleFormSubmitted } from '../../background/formDetection/handler';
import {
  flushPendingSubmissions,
  handleFieldsSubmitted,
} from '../../background/policy/submissions';
import { recordFormDetection } from '../../background/session/state';
import { setAppSettings } from '../../background/settings/storage';
import {
  handleConfirmPendingCredential,
  handleDiscardPendingCredential,
  handleSaveCredential,
} from '../../background/vault/credentials/handler';
import * as pending from '../../background/vault/credentials/pendingCapture';
import { getPendingCredential } from '../../background/vault/credentials/pendingCapture';
import {
  handleGetSaveNotice,
  handleResolveSaveNotice,
  NOTICE_TTL_MS,
} from '../../background/vault/credentials/saveNotice';
import { getCredentials, saveCredential } from '../../background/vault/credentials/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { clearCachedUnlockKey, readVaultIndex } from '../../background/vault/storage';
import { unlockVault } from '../../background/vault/unlock';
import type { SubmittedField } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';

const ORIGIN = normalizeOrigin('https://example.com');
const PASSPHRASE = 'correct horse battery staple';
const ALIAS = 'x1@you.anonaddy.me';
const ctx = { sender: { tab: { id: 7 }, frameId: 0 } as never };
const GET = { type: 'GET_SAVE_NOTICE' as const };

const field = (name: string, type: string, value: string): SubmittedField => ({
  tagName: 'input',
  type,
  name,
  id: null,
  required: true,
  autocomplete: null,
  value,
});

async function submit(password = 'hunter2', user = 'alice@example.com', at = 1000) {
  await handleFieldsSubmitted({
    type: 'FIELDS_SUBMITTED',
    payload: {
      origin: ORIGIN,
      at,
      fields: [{ label: 'E-mail', filledByExtension: false, dataType: 'email' }],
    },
  });
  return handleFormSubmitted(
    {
      type: 'FORM_SUBMITTED',
      payload: {
        origin: ORIGIN,
        formIndex: 0,
        at,
        fields: [field('email', 'email', user), field('password', 'password', password)],
      },
    },
    ctx,
  );
}

const resolve = (id: number, decision: 'save' | 'discard') =>
  handleResolveSaveNotice({ type: 'RESOLVE_SAVE_NOTICE', payload: { id, decision } }, ctx);

async function noticeId(): Promise<number> {
  const notice = await handleGetSaveNotice(GET, ctx);
  if (!notice) throw new Error('no notice');
  return notice.id;
}

beforeEach(async () => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  await setAppSettings({ consentAccepted: true });
  await createRootIdentity(PASSPHRASE);
});

describe('the save notice', () => {
  it('writes nothing to the vault on submit, and offers Save without any value', async () => {
    expect(await submit()).toEqual({ captured: true });
    expect(await getCredentials(ORIGIN)).toEqual([]);

    const notice = await handleGetSaveNotice(GET, ctx);
    expect(notice).toEqual({
      id: expect.any(Number),
      host: 'example.com',
      action: 'save',
      alias: false,
    });
    expect(JSON.stringify(notice)).not.toMatch(/hunter2|alice/);
  });

  it('saves on the answer, once', async () => {
    await submit();
    const id = await noticeId();

    expect(await resolve(id, 'save')).toEqual({ done: true });
    expect(await getCredentials(ORIGIN)).toEqual([
      { kind: 'password', username: 'alice@example.com', password: 'hunter2' },
    ]);
    expect(await resolve(id, 'save')).toEqual({ done: false });
    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();
  });

  it('offers Update for a new password of a saved account, and nothing for the same one', async () => {
    await saveCredential(ORIGIN, {
      kind: 'password',
      username: 'alice@example.com',
      password: 'a',
    });

    expect(await submit('a')).toEqual({ captured: false });
    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();

    await submit('b');
    expect((await handleGetSaveNotice(GET, ctx))?.action).toBe('update');
  });

  it('keeps each tab to its own capture and refuses a frame', async () => {
    await submit();
    const other = { sender: { tab: { id: 8 }, frameId: 0 } as never };
    expect(await handleGetSaveNotice(GET, other)).toBeNull();
    await expect(
      handleGetSaveNotice(GET, { sender: { tab: { id: 7 }, frameId: 2 } as never }),
    ).rejects.toThrow('NOT_ALLOWED');
  });

  it('leaves an old capture to the popup', async () => {
    await submit();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + NOTICE_TTL_MS + 1);
    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();
    expect(await getPendingCredential(ORIGIN)).not.toBeNull();
  });

  it('says the vault is locked and cannot save', async () => {
    await submit();
    await clearCachedUnlockKey();
    expect((await handleGetSaveNotice(GET, ctx))?.action).toBe('locked');
  });
});

describe('Discard', () => {
  const history = async () => (await readVaultIndex()).submissionHistory.map((entry) => entry.at);

  beforeEach(async () => {
    // The history keeps the fields of any site that are personal data.
    await submit('first', 'bob@example.com', 500);
    await resolve(await noticeId(), 'discard');
  });

  it('removes what that submission recorded, and only that', async () => {
    await submit('p', 'alice@example.com', 1000);
    await resolve(await noticeId(), 'save');
    await submit('q', 'carol@example.com', 2000);
    expect(await history()).toEqual([1000, 2000]);

    expect(await resolve(await noticeId(), 'discard')).toEqual({ done: true });
    expect(await history()).toEqual([1000]);
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });

  it('turns off the alias made for that sign-up', async () => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    await rememberNewAlias(ORIGIN, ALIAS);
    await submit('p', ALIAS);
    expect((await handleGetSaveNotice(GET, ctx))?.alias).toBe(true);

    await resolve(await noticeId(), 'discard');
    expect(disable).toHaveBeenCalledWith(ORIGIN);
    expect(await isNewAlias(ORIGIN, [ALIAS])).toBe(false);
  });

  it('does the same from the popup, and says when the alias stays', async () => {
    vi.spyOn(aliases, 'disableSiteAlias').mockRejectedValue(new Error('offline'));
    await rememberNewAlias(ORIGIN, ALIAS);
    await submit('p', ALIAS);

    expect(
      await handleDiscardPendingCredential({
        type: 'DISCARD_PENDING_CREDENTIAL',
        payload: { origin: ORIGIN, tabId: 7, capturedAt: await noticeId() },
      }),
    ).toEqual({ aliasKept: true });
    expect(await history()).toEqual([]);
  });

  it('keeps the alias of an account already saved', async () => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    await rememberNewAlias(ORIGIN, ALIAS);
    await saveCredential(ORIGIN, { kind: 'password', username: ALIAS, password: 'old' });
    await submit('typo', ALIAS);
    await resolve(await noticeId(), 'discard');
    expect(disable).not.toHaveBeenCalled();
  });

  it('forgets a new alias after a while', async () => {
    await rememberNewAlias(ORIGIN, ALIAS);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + NEW_ALIAS_TTL_MS);
    expect(await isNewAlias(ORIGIN, [ALIAS])).toBe(false);
  });
});

const submitForm = (fields: SubmittedField[], at = 1000) =>
  handleFormSubmitted(
    { type: 'FORM_SUBMITTED', payload: { origin: ORIGIN, formIndex: 0, at, fields } },
    ctx,
  );

const answer = async (decision: 'save' | 'discard') => resolve(await noticeId(), decision);

const password = (name: string, value: string, extra: Partial<SubmittedField> = {}) => ({
  ...field(name, 'password', value),
  ...extra,
});

describe('a change of password', () => {
  const forms: [string, SubmittedField[]][] = [
    [
      'by autocomplete',
      [
        password('a', 'OLD', { autocomplete: 'current-password' }),
        password('b', 'GENERATED', { autocomplete: 'new-password' }),
        password('c', 'GENERATED', { autocomplete: 'new-password' }),
      ],
    ],
    [
      'by name',
      [
        password('current_password', 'OLD'),
        password('new_password', 'GENERATED'),
        password('confirm', 'GENERATED'),
      ],
    ],
    [
      'by name, all marked new-password',
      [
        password('current_password', 'OLD', { autocomplete: 'new-password' }),
        password('new_password', 'GENERATED', { autocomplete: 'new-password' }),
        password('confirm', 'GENERATED', { autocomplete: 'new-password' }),
      ],
    ],
    [
      'by label, all marked new-password',
      [
        password('p0', 'OLD', { label: 'Senha atual', autocomplete: 'new-password' }),
        password('p1', 'GENERATED', { autocomplete: 'new-password' }),
      ],
    ],
    [
      'by the current one alone',
      [password('senha_atual', 'OLD'), password('p1', 'GENERATED'), password('p2', 'GENERATED')],
    ],
    [
      'by label',
      [
        password('p0', 'OLD', { label: 'Senha atual' }),
        password('p1', 'GENERATED', { label: 'Nova senha' }),
      ],
    ],
    ['with the current one unmarked', [password('p', 'OLD'), password('newPassword', 'GENERATED')]],
  ];

  it.each(forms)('keeps the new password, told %s', async (_how, fields) => {
    await saveCredential(ORIGIN, { kind: 'password', username: 'a@b.co', password: 'OLD' });
    await submitForm([field('email', 'email', 'a@b.co'), ...fields]);

    expect((await handleGetSaveNotice(GET, ctx))?.action).toBe('update');
    await answer('save');
    expect(await getCredentials(ORIGIN)).toMatchObject([{ password: 'GENERATED' }]);
  });

  it('keeps the password in use while the new one is left empty', async () => {
    await submitForm([password('current_password', 'OLD'), password('new_password', '')]);
    expect((await getPendingCredential(ORIGIN))?.password).toBe('OLD');
  });
});

describe('the alias of a saved account', () => {
  const fromNotice = () => answer('save');
  const fromPopup = async () => {
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ url: `${ORIGIN}/` } as never);
    await handleConfirmPendingCredential({
      type: 'CONFIRM_PENDING_CREDENTIAL',
      payload: { origin: ORIGIN, tabId: 7 },
    });
  };

  it.each([
    ['the notice', fromNotice],
    ['the popup', fromPopup],
  ])('stays on a later Discard, once saved from %s', async (_where, save) => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    await rememberNewAlias(ORIGIN, ALIAS);
    await submitForm([
      field('email', 'email', ALIAS),
      field('username', 'text', 'joao'),
      password('password', 'good'),
    ]);
    await save();

    await submit('typo', ALIAS, 2000);
    expect((await handleGetSaveNotice(GET, ctx))?.alias).toBe(false);
    await answer('discard');
    expect(disable).not.toHaveBeenCalled();
  });
});

describe('the popup and the notice answering at once', () => {
  const inPopup = { origin: ORIGIN, tabId: 7 };
  const popup = {
    save: () =>
      handleConfirmPendingCredential({ type: 'CONFIRM_PENDING_CREDENTIAL', payload: inPopup }),
    discard: (capturedAt: number) =>
      handleDiscardPendingCredential({
        type: 'DISCARD_PENDING_CREDENTIAL',
        payload: { ...inPopup, capturedAt },
      }),
  };

  it.each([
    ['discard', 'save', 'first'],
    ['discard', 'save', 'second'],
    ['save', 'discard', 'first'],
    ['save', 'discard', 'second'],
  ] as const)('popup %s and notice %s, popup %s: only one wins', async (mine, theirs, turn) => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    vi.spyOn(fakeBrowser.tabs, 'get').mockResolvedValue({ url: `${ORIGIN}/` } as never);
    await rememberNewAlias(ORIGIN, ALIAS);
    await submit('p', ALIAS);
    const id = await noticeId();

    const calls = [() => popup[mine](id), () => resolve(id, theirs)];
    if (turn === 'second') calls.reverse();
    await Promise.allSettled(calls.map((call) => call()));

    const saved = (await getCredentials(ORIGIN)).length > 0;
    expect(saved).not.toBe(disable.mock.calls.length > 0);
  });
});

describe('Discard after the vault locked', () => {
  const entries = async () => (await readVaultIndex()).submissionHistory;
  const unlock = async () => {
    await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });
    await flushPendingSubmissions();
  };

  it('says it did not finish, keeps the capture, and finishes once unlocked', async () => {
    await submit();
    await clearCachedUnlockKey();

    expect(await answer('discard')).toEqual({ done: false, locked: true });
    expect(await handleGetSaveNotice(GET, ctx)).toMatchObject({ action: 'locked', held: true });
    await unlock();
    expect(await handleGetSaveNotice(GET, ctx)).toMatchObject({ action: 'save', held: true });
    expect(await answer('discard')).toEqual({ done: true });
    expect(await entries()).toEqual([]);
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });

  it('does the same for the new alias', async () => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    await rememberNewAlias(ORIGIN, ALIAS);
    await submit('p', ALIAS);
    await clearCachedUnlockKey();

    expect(await answer('discard')).toEqual({ done: false, locked: true });
    expect(disable).not.toHaveBeenCalled();
    await unlock();
    await answer('discard');
    expect(disable).toHaveBeenCalledWith(ORIGIN);
  });

  it('discards at once what was sent with the vault already locked', async () => {
    await clearCachedUnlockKey();
    await submit();

    expect(await answer('discard')).toEqual({ done: true });
    await unlock();
    expect(await entries()).toEqual([]);
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });

  it('still knows the vault holds a record that was written on an unlock', async () => {
    await clearCachedUnlockKey();
    await submit();
    await unlock();
    await clearCachedUnlockKey();

    expect(await answer('discard')).toEqual({ done: false, locked: true });
  });
});

describe('the notice on screen', () => {
  it('is still answered for after the time limit of a new one', async () => {
    await submit();
    const id = await noticeId();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + NOTICE_TTL_MS + 1);
    expect(await handleGetSaveNotice({ ...GET, payload: { id } }, ctx)).toMatchObject({ id });
  });
});

describe('a Discard that is waiting', () => {
  it('is not overruled by the countdown, only by a press on Save', async () => {
    await submit();
    const id = await noticeId();
    await clearCachedUnlockKey();
    await resolve(id, 'discard');
    await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });

    const auto = { id, decision: 'save' as const, auto: true };
    expect(await handleResolveSaveNotice({ type: 'RESOLVE_SAVE_NOTICE', payload: auto }, ctx)) //
      .toEqual({ done: false, held: true });
    expect(await getCredentials(ORIGIN)).toEqual([]);
    expect(await resolve(id, 'save')).toEqual({ done: true });
  });
});

describe('the popup’s Discard', () => {
  it('leaves a capture newer than the one it showed', async () => {
    await submit('first', 'alice@example.com', 1000);
    const shown = await noticeId();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5);
    await submit('second', 'alice@example.com', 2000);

    expect(
      await handleDiscardPendingCredential({
        type: 'DISCARD_PENDING_CREDENTIAL',
        payload: { origin: ORIGIN, tabId: 7, capturedAt: shown },
      }),
    ).toEqual({ stale: true });
    expect((await getPendingCredential(ORIGIN))?.password).toBe('second');
  });
});

describe('the record of new aliases', () => {
  it('keeps both of two writes made at once', async () => {
    const other = normalizeOrigin('https://other.example');
    await Promise.all([rememberNewAlias(ORIGIN, ALIAS), rememberNewAlias(other, ALIAS)]);
    expect(await isNewAlias(ORIGIN, [ALIAS])).toBe(true);
    expect(await isNewAlias(other, [ALIAS])).toBe(true);

    await Promise.all([forgetNewAlias(ORIGIN), rememberNewAlias(other, 'b@you.anonaddy.me')]);
    expect(await isNewAlias(ORIGIN, [ALIAS])).toBe(false);
    expect(await isNewAlias(other, ['b@you.anonaddy.me'])).toBe(true);
  });

  it('leaves no capture behind a saved login when forgetting the alias fails', async () => {
    await rememberNewAlias(ORIGIN, ALIAS);
    await submit('p', ALIAS);
    const id = await noticeId();
    const set = fakeBrowser.storage.session.set.bind(fakeBrowser.storage.session);
    vi.spyOn(fakeBrowser.storage.session, 'set').mockImplementation(async (items) => {
      if ('if_new_aliases_v1' in items) throw new Error('quota');
      return set(items);
    });

    expect(await resolve(id, 'save')).toEqual({ done: true });
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });
});

describe('a one-time code or a card secret', () => {
  const secret = (name: string, value: string, autocomplete: string | null = null) => ({
    ...field(name, 'password', value),
    autocomplete,
  });
  const email = field('email', 'email', 'a@b.co');
  const send = (...fields: SubmittedField[]) =>
    handleFormSubmitted(
      { type: 'FORM_SUBMITTED', payload: { origin: ORIGIN, formIndex: 0, at: 1000, fields } },
      ctx,
    );
  const save = (username: string | null) =>
    saveCredential(ORIGIN, { kind: 'password', username, password: 'GOOD' });
  // What the countdown on the page does once it runs out.
  const autoSave = async () => {
    const notice = await handleGetSaveNotice(GET, ctx);
    if (!notice) return;
    await handleResolveSaveNotice(
      { type: 'RESOLVE_SAVE_NOTICE', payload: { id: notice.id, decision: 'save', auto: true } },
      ctx,
    );
  };

  it.each([
    [
      'one-time-code after current-password',
      'current-password',
      secret('otp', '1', 'one-time-code'),
    ],
    ['an "otp" with no autocomplete', 'current-password', secret('otp', '1')],
    ['a "token" with no autocomplete', 'current-password', secret('token', '1')],
    ['a CVV marked new-password', 'current-password', secret('cvv', '1', 'new-password')],
    ['a PIN marked new-password', null, secret('pin', '1', 'new-password')],
    ['a one-time code, password unmarked', null, secret('otp', '1', 'one-time-code')],
    ['a CVV with no autocomplete', 'current-password', secret('cvv', '1')],
  ])('beside the password, %s: the password is the one kept', async (_name, mark, other) => {
    await save('a@b.co');

    await send(email, secret('password', 'CHANGED', mark), other);
    await autoSave();
    expect(await getCredentials(ORIGIN)).toMatchObject([{ password: 'GOOD' }]);
    await answer('save');

    expect(await getCredentials(ORIGIN)).toMatchObject([{ password: 'CHANGED' }]);
  });

  it.each([
    [
      'a login with a one-time code',
      'a@b.co',
      [email, secret('password', 'GOOD', 'current-password'), secret('otp', '1', 'one-time-code')],
    ],
    ['a checkout with only the CVV', 'a@b.co', [email, secret('cvv', '987', 'cc-csc')]],
    ['the code screen of a two-step login', null, [secret('otp', '123456', 'one-time-code')]],
  ])('leaves the vault alone after the countdown: %s', async (_name, username, fields) => {
    await save(username);

    expect(await send(...fields)).toEqual({ captured: false });
    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();
    await autoSave();

    expect(await getCredentials(ORIGIN)).toMatchObject([{ password: 'GOOD' }]);
  });
});

describe('the alias of an account saved by hand', () => {
  const saveByHand = () =>
    handleSaveCredential({
      type: 'SAVE_CREDENTIAL',
      payload: {
        origin: ORIGIN,
        credential: { kind: 'password', username: ALIAS, password: 'GOOD' },
      },
    });

  it.each([
    [
      'a typo sent locked after the save',
      async () => {
        await saveByHand();
        await clearCachedUnlockKey();
        await submit('typo', ALIAS);
        await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });
      },
    ],
    [
      'a typo sent locked, the account saved some other way',
      async () => {
        await saveCredential(ORIGIN, { kind: 'password', username: ALIAS, password: 'GOOD' });
        await clearCachedUnlockKey();
        await submit('typo', ALIAS);
        await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });
      },
    ],
    [
      'a capture already waiting when it is saved',
      async () => {
        await submit('typo', ALIAS);
        await saveByHand();
      },
    ],
  ])('is neither announced nor turned off by Discard: %s', async (_name, arrange) => {
    const disable = vi.spyOn(aliases, 'disableSiteAlias').mockResolvedValue();
    await rememberNewAlias(ORIGIN, ALIAS);
    await arrange();

    const notice = await handleGetSaveNotice(GET, ctx);
    expect(notice).toMatchObject({ action: 'update', alias: false });
    await resolve(notice?.id as number, 'discard');

    expect(disable).not.toHaveBeenCalled();
  });
});

describe('a password already saved', () => {
  const save = () =>
    saveCredential(ORIGIN, { kind: 'password', username: 'a@b.co', password: 'GOOD' });

  it('is not replaced by the countdown, whatever the field was called', async () => {
    await save();
    await submit('123456', 'a@b.co');
    const id = await noticeId();

    const auto = { id, decision: 'save' as const, auto: true };
    expect(await handleResolveSaveNotice({ type: 'RESOLVE_SAVE_NOTICE', payload: auto }, ctx)) //
      .toEqual({ done: false });
    expect(await getCredentials(ORIGIN)).toMatchObject([{ password: 'GOOD' }]);
    expect(await getPendingCredential(ORIGIN)).not.toBeNull();
  });

  it('keeps the capture a Discard is still waiting on', async () => {
    await submit('GOOD', 'a@b.co');
    const id = await noticeId();
    await clearCachedUnlockKey();
    await resolve(id, 'discard');
    await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });
    await save();

    expect(await handleGetSaveNotice(GET, ctx)).toMatchObject({ held: true });
    expect(await getPendingCredential(ORIGIN)).not.toBeNull();
  });

  it('draws no notice when sent again while locked', async () => {
    await save();
    await clearCachedUnlockKey();
    await submit('GOOD', 'a@b.co');
    await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });

    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });
});

describe('with no vault yet', () => {
  it('draws no notice: there is nothing to unlock', async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });

    await submit();

    expect(await handleGetSaveNotice(GET, ctx)).toBeNull();
  });
});

const typed = (name: string, value: string, autocomplete: string): SubmittedField => ({
  ...field(name, name === 'email' ? 'email' : 'password', value),
  autocomplete,
});

const send = (fields: SubmittedField[]) =>
  handleFormSubmitted(
    { type: 'FORM_SUBMITTED', payload: { origin: ORIGIN, formIndex: 0, at: 1, fields } },
    ctx,
  );

const logIn = (user: string, password: string) =>
  send([typed('email', user, 'username'), typed('password', password, 'current-password')]);

const changePassword = () =>
  send([
    typed('email', 'a@b.co', 'username'),
    typed('current_password', 'OLD', 'current-password'),
    typed('new_password', 'GENERATED', 'new-password'),
  ]);

const save = (username: string, password: string) =>
  saveCredential(ORIGIN, { kind: 'password', username, password });

describe('a login equal to the saved one', () => {
  it('keeps the new password of a change form waiting', async () => {
    await save('a@b.co', 'OLD');
    await changePassword();

    expect(await logIn('a@b.co', 'OLD')).toEqual({ captured: false });
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
    expect((await handleGetSaveNotice(GET, ctx))?.action).toBe('update');
  });

  it('keeps the capture of another account', async () => {
    await save('a@b.co', 'OLD');
    await logIn('c@d.co', 'theirs');

    await logIn('a@b.co', 'OLD');
    expect((await getPendingCredential(ORIGIN))?.identifier).toBe('c@d.co');
  });

  it('takes back a wrong password of the same account', async () => {
    await save('a@b.co', 'OLD');
    await logIn('a@b.co', 'typo');

    await logIn('a@b.co', 'OLD');
    expect(await getPendingCredential(ORIGIN)).toBeNull();
  });

  it('does not replace a waiting new password while the vault is locked', async () => {
    await save('a@b.co', 'OLD');
    await changePassword();
    await clearCachedUnlockKey();

    expect(await logIn('a@b.co', 'OLD')).toEqual({ captured: false });
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
  });

  it('does not replace it when the vault unlocks between the lookup and the decision', async () => {
    await save('a@b.co', 'OLD');
    await changePassword();
    await clearCachedUnlockKey();
    const read = pending.getPendingCredential;
    vi.spyOn(pending, 'getPendingCredential').mockImplementationOnce(async (origin) => {
      await unlockVault({ unlockMethod: 'passphrase', passphrase: PASSPHRASE });
      return read(origin);
    });

    expect(await logIn('a@b.co', 'OLD')).toEqual({ captured: false });
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
  });

  it('keeps the new password after a login that already used it', async () => {
    await save('a@b.co', 'OLD');
    await changePassword();
    await logIn('a@b.co', 'GENERATED');

    await logIn('a@b.co', 'OLD');
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
  });

  it('keeps it too when the vault locks after that login', async () => {
    await save('a@b.co', 'OLD');
    await changePassword();
    await logIn('a@b.co', 'GENERATED');
    await clearCachedUnlockKey();

    await logIn('a@b.co', 'OLD');
    expect((await getPendingCredential(ORIGIN))?.password).toBe('GENERATED');
  });
});

describe('the badge after the notice', () => {
  const elsewhere = {
    sender: { tab: { id: 7 }, frameId: 0, url: 'https://app.example.org/home' } as never,
  };

  it('counts the site the tab shows now, not the captured one', async () => {
    const setBadgeText = vi.fn(async () => {});
    fakeBrowser.action.setBadgeText = setBadgeText;
    await recordFormDetection(ORIGIN, [], 1, 2, []);

    await submit();
    const id = await noticeId();
    setBadgeText.mockClear();
    await handleResolveSaveNotice(
      { type: 'RESOLVE_SAVE_NOTICE', payload: { id, decision: 'save' } },
      elsewhere,
    );
    expect(setBadgeText).toHaveBeenLastCalledWith({ tabId: 7, text: '' });

    // Already saved by the time the notice asks.
    await submit('other');
    await save('alice@example.com', 'other');
    setBadgeText.mockClear();
    expect(await handleGetSaveNotice(GET, elsewhere)).toBeNull();
    expect(setBadgeText).toHaveBeenLastCalledWith({ tabId: 7, text: '' });
  });
});
