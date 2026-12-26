import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createRootIdentity } from '../../../../background/vault/setup';
import {
  getCachedUnlockKey,
  VaultLockedError,
  VaultNotInitializedError,
} from '../../../../background/vault/storage';
import { lockVault, requireUnlocked, unlockVault } from '../../../../background/vault/unlock';

const PASSPHRASE = 'correct horse battery staple';
const input = { unlockMethod: 'passphrase' as const, passphrase: PASSPHRASE };

describe('unlockVault / lockVault / requireUnlocked', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('unlocks with the correct passphrase and leaves a working cached key', async () => {
    await createRootIdentity(PASSPHRASE);
    await lockVault();

    const data = await unlockVault(input);
    expect(data.schemaVersion).toBe(1);
    expect(await getCachedUnlockKey()).not.toBeNull();
    expect(await requireUnlocked()).toEqual(data);
  });

  it('rejects a wrong passphrase and does not cache a key', async () => {
    await createRootIdentity(PASSPHRASE);
    await lockVault();

    await expect(unlockVault({ ...input, passphrase: 'wrong passphrase' })).rejects.toThrow();
    expect(await getCachedUnlockKey()).toBeNull();
  });

  it('throws VaultNotInitializedError when no vault exists yet', async () => {
    await expect(unlockVault(input)).rejects.toThrow(VaultNotInitializedError);
  });

  it('lockVault clears the cache so requireUnlocked then throws VaultLockedError', async () => {
    await createRootIdentity(PASSPHRASE);
    await lockVault();

    await expect(requireUnlocked()).rejects.toThrow(VaultLockedError);
  });

  it('requireUnlocked throws VaultLockedError before any unlock has happened', async () => {
    await expect(requireUnlocked()).rejects.toThrow(VaultLockedError);
  });
});
