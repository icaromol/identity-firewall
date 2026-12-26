import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { randomBytes } from '../../../../background/vault/crypto';
import {
  addPasskey,
  PasskeyNotRegisteredError,
  removePasskey,
} from '../../../../background/vault/keyring';
import { createRootIdentity } from '../../../../background/vault/setup';
import {
  getCachedUnlockKey,
  getKeyring,
  getPasskeyCredentialIds,
  isVaultFormatOutdated,
  VaultFormatOutdatedError,
  VaultLockedError,
} from '../../../../background/vault/storage';
import { lockVault, unlockVault } from '../../../../background/vault/unlock';
import { bytesToBase64 } from '../../../../shared/bytes';

const PASSPHRASE = 'correct horse battery staple';
const byPassphrase = { unlockMethod: 'passphrase' as const, passphrase: PASSPHRASE };

function passkey(credentialId: string) {
  return { credentialId, prfOutputB64: bytesToBase64(randomBytes(32)) };
}
const byPasskey = (key: { credentialId: string; prfOutputB64: string }) => ({
  unlockMethod: 'passkey' as const,
  rpId: 'chrome-extension://fixture',
  ...key,
});

async function dataKey(): Promise<unknown> {
  return (await fakeBrowser.storage.session.get('if_vault_data_key_v2')).if_vault_data_key_v2;
}

beforeEach(async () => {
  fakeBrowser.reset();
  await createRootIdentity(PASSPHRASE);
});

describe('keyring', () => {
  it('opens the same data key by passphrase and by each passkey', async () => {
    const atSetup = await dataKey();
    const first = passkey('first');
    const second = passkey('second');
    await addPasskey(PASSPHRASE, first);
    await addPasskey(PASSPHRASE, second);
    expect(await getPasskeyCredentialIds()).toEqual(['first', 'second']);

    for (const input of [byPassphrase, byPasskey(first), byPasskey(second)]) {
      await lockVault();
      await unlockVault(input);
      expect(await dataKey()).toBe(atSetup);
    }
  });

  it('never stores the data key or the PRF output unwrapped', async () => {
    const first = passkey('first');
    await addPasskey(PASSPHRASE, first);
    const persisted = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(persisted).not.toContain(await dataKey());
    expect(persisted).not.toContain(first.prfOutputB64);
    expect(persisted).not.toContain(PASSPHRASE);
  });

  it('refuses a wrong PRF output without caching a key', async () => {
    await addPasskey(PASSPHRASE, passkey('first'));
    await lockVault();
    await expect(unlockVault(byPasskey(passkey('first')))).rejects.toThrow();
    expect(await getCachedUnlockKey()).toBeNull();
  });

  it('removes a passkey, which then no longer unlocks, keeping the passphrase', async () => {
    const first = passkey('first');
    await addPasskey(PASSPHRASE, first);
    await removePasskey(PASSPHRASE, 'first');
    expect(await getPasskeyCredentialIds()).toEqual([]);

    await lockVault();
    await expect(unlockVault(byPasskey(first))).rejects.toThrow(PasskeyNotRegisteredError);
    await unlockVault(byPassphrase);
    expect(await getCachedUnlockKey()).not.toBeNull();
  });

  it('needs an unlocked vault to add or remove', async () => {
    await addPasskey(PASSPHRASE, passkey('first'));
    await lockVault();
    await expect(addPasskey(PASSPHRASE, passkey('second'))).rejects.toThrow(VaultLockedError);
    await expect(removePasskey(PASSPHRASE, 'first')).rejects.toThrow(VaultLockedError);
    expect(await getCachedUnlockKey()).toBeNull();
    expect(await getPasskeyCredentialIds()).toEqual(['first']);
  });

  it('needs the right passphrase again even while unlocked', async () => {
    await addPasskey(PASSPHRASE, passkey('first'));
    const before = await getKeyring();
    await expect(addPasskey('wrong passphrase!', passkey('second'))).rejects.toThrow();
    await expect(removePasskey('wrong passphrase!', 'first')).rejects.toThrow();
    expect(await getKeyring()).toEqual(before);
  });

  it('refuses to remove an unknown credential', async () => {
    await expect(removePasskey(PASSPHRASE, 'nope')).rejects.toThrow(PasskeyNotRegisteredError);
  });

  it('reports a vault from before the keyring as outdated instead of a wrong passphrase', async () => {
    expect(await isVaultFormatOutdated()).toBe(false);
    await fakeBrowser.storage.local.remove('if_vault_keyring_v1');
    await lockVault();

    expect(await isVaultFormatOutdated()).toBe(true);
    await expect(unlockVault(byPassphrase)).rejects.toThrow(VaultFormatOutdatedError);
  });
});
