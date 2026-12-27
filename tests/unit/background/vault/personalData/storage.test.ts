import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  getPersonalData,
  setPersonalData,
} from '../../../../../background/vault/personalData/storage';
import { createRootIdentity } from '../../../../../background/vault/setup';
import { VaultLockedError } from '../../../../../background/vault/storage';
import { lockVault } from '../../../../../background/vault/unlock';
import type { UnlockInput } from '../../../../../shared/messages';

const passphraseInput: Extract<UnlockInput, { unlockMethod: 'passphrase' }> = {
  unlockMethod: 'passphrase',
  passphrase: 'correct horse battery staple',
};

describe('personalData storage', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(passphraseInput.passphrase);
  });

  it('getPersonalData returns an empty object on a fresh vault', async () => {
    expect(await getPersonalData()).toEqual({});
  });

  it('setPersonalData round-trips a single field', async () => {
    const result = await setPersonalData({ firstName: 'Alice' });
    expect(result).toEqual({ firstName: 'Alice' });
    expect(await getPersonalData()).toEqual({ firstName: 'Alice' });
  });

  it('a second patch preserves fields not included in it', async () => {
    await setPersonalData({ firstName: 'Alice' });
    const result = await setPersonalData({ email: 'alice@example.com' });

    expect(result).toEqual({ firstName: 'Alice', email: 'alice@example.com' });
    expect(await getPersonalData()).toEqual({ firstName: 'Alice', email: 'alice@example.com' });
  });

  it('a patch overwrites an already-set field with a new value', async () => {
    await setPersonalData({ firstName: 'Alice' });
    const result = await setPersonalData({ firstName: 'Alicia' });

    expect(result).toEqual({ firstName: 'Alicia' });
  });

  it('an explicit undefined-valued key in the patch does not clear an existing field', async () => {
    await setPersonalData({ firstName: 'Alice', email: 'alice@example.com' });
    const result = await setPersonalData({ firstName: 'Alicia', email: undefined });

    expect(result).toEqual({ firstName: 'Alicia', email: 'alice@example.com' });
  });

  it('getPersonalData rejects with VaultLockedError when locked', async () => {
    await lockVault();
    await expect(getPersonalData()).rejects.toThrow(VaultLockedError);
  });

  it('setPersonalData rejects with VaultLockedError when locked', async () => {
    await lockVault();
    await expect(setPersonalData({ firstName: 'Alice' })).rejects.toThrow(VaultLockedError);
  });
});
