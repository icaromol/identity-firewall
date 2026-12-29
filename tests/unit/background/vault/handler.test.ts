import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setAppSettings } from '../../../../background/settings/storage';
import { randomBytes } from '../../../../background/vault/crypto';
import {
  handleAddPasskey,
  handleCreateRootIdentity,
  handleExportVaultBackup,
  handleRemovePasskey,
  handleRestoreVaultBackup,
  handleVaultLock,
  handleVaultStatus,
  handleVaultUnlock,
} from '../../../../background/vault/handler';
import { VaultLockedError } from '../../../../background/vault/storage';
import { bytesToBase64 } from '../../../../shared/bytes';
import type {
  CreateRootIdentityMessage,
  ExportVaultBackupMessage,
  RestoreVaultBackupMessage,
  VaultLockMessage,
  VaultStatusMessage,
  VaultUnlockMessage,
} from '../../../../shared/messages';

const passphraseInput = {
  unlockMethod: 'passphrase' as const,
  passphrase: 'correct horse battery staple',
};

const statusMessage: VaultStatusMessage = { type: 'VAULT_STATUS' };

describe('vault handlers', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });
  });

  it('walks the full state machine: uninitialized -> initialized+locked -> unlocked -> locked', async () => {
    expect(await handleVaultStatus(statusMessage)).toEqual({
      initialized: false,
      locked: true,
      outdated: false,
      passkeyCredentialIds: [],
    });

    const createMessage: CreateRootIdentityMessage = {
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: passphraseInput.passphrase },
    };
    await handleCreateRootIdentity(createMessage);

    // createRootIdentity caches the unlock key as its last step, so
    // immediately after setup the vault is initialized AND unlocked.
    expect(await handleVaultStatus(statusMessage)).toEqual({
      initialized: true,
      locked: false,
      outdated: false,
      passkeyCredentialIds: [],
    });

    const lockMessage: VaultLockMessage = { type: 'VAULT_LOCK' };
    await handleVaultLock(lockMessage);

    expect(await handleVaultStatus(statusMessage)).toEqual({
      initialized: true,
      locked: true,
      outdated: false,
      passkeyCredentialIds: [],
    });
  });

  it('handleVaultUnlock unlocks a locked vault', async () => {
    await handleCreateRootIdentity({
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: passphraseInput.passphrase },
    });
    await handleVaultLock({ type: 'VAULT_LOCK' });

    const unlockMessage: VaultUnlockMessage = {
      type: 'VAULT_UNLOCK',
      payload: passphraseInput,
    };
    await handleVaultUnlock(unlockMessage);

    expect((await handleVaultStatus(statusMessage)).locked).toBe(false);
  });

  it('handleVaultUnlock surfaces VaultLockedError-shaped failures with the literal error message intact', async () => {
    // No vault exists yet -- unlockVault throws VaultNotInitializedError,
    // whose .message ('VAULT_NOT_INITIALIZED') is what dispatch.ts's
    // err.message convention surfaces to the caller.
    const unlockMessage: VaultUnlockMessage = {
      type: 'VAULT_UNLOCK',
      payload: passphraseInput,
    };
    await expect(handleVaultUnlock(unlockMessage)).rejects.toThrow('VAULT_NOT_INITIALIZED');
  });

  it('handleAddPasskey / handleRemovePasskey show up in VAULT_STATUS', async () => {
    await handleCreateRootIdentity({
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: passphraseInput.passphrase },
    });
    const passphrase = passphraseInput.passphrase;
    await handleAddPasskey({
      type: 'ADD_PASSKEY',
      payload: {
        passphrase,
        credentialId: 'fixture-credential-id',
        prfOutputB64: bytesToBase64(randomBytes(32)),
      },
    });

    expect(await handleVaultStatus(statusMessage)).toEqual({
      initialized: true,
      locked: false,
      outdated: false,
      passkeyCredentialIds: ['fixture-credential-id'],
    });

    await handleRemovePasskey({
      type: 'REMOVE_PASSKEY',
      payload: { passphrase, credentialId: 'fixture-credential-id' },
    });
    expect((await handleVaultStatus(statusMessage)).passkeyCredentialIds).toEqual([]);
  });

  it('VaultLockedError carries the literal message dispatch.ts surfaces to callers', () => {
    expect(new VaultLockedError().message).toBe('VAULT_LOCKED');
  });

  it('handleExportVaultBackup / handleRestoreVaultBackup round-trip through the handler layer', async () => {
    await handleCreateRootIdentity({
      type: 'CREATE_ROOT_IDENTITY',
      payload: { passphrase: passphraseInput.passphrase },
    });

    const exportMessage: ExportVaultBackupMessage = {
      type: 'EXPORT_VAULT_BACKUP',
      payload: { backupPassphrase: 'backup-passphrase-1234' },
    };
    const bundle = await handleExportVaultBackup(exportMessage);
    expect(bundle.formatVersion).toBe(2);
    expect(bundle.kdf).toBe('argon2id');

    // A restore onto this SAME already-initialized vault correctly rejects
    // (restoreNewVault's own guard) -- proving the handler propagates
    // export.ts's real error, not swallowing or reshaping it.
    const restoreMessage: RestoreVaultBackupMessage = {
      type: 'RESTORE_VAULT_BACKUP',
      payload: {
        bundle,
        backupPassphrase: 'backup-passphrase-1234',
        newPassphrase: passphraseInput.passphrase,
      },
    };
    await expect(handleRestoreVaultBackup(restoreMessage)).rejects.toThrow(
      'VAULT_ALREADY_INITIALIZED',
    );
  });
});

describe('a passphrase hint that cannot be written', () => {
  it('does not report the created vault as failed', async () => {
    fakeBrowser.reset();
    await setAppSettings({ consentAccepted: true });
    const set = fakeBrowser.storage.local.set.bind(fakeBrowser.storage.local);
    const spy = vi.spyOn(fakeBrowser.storage.local, 'set').mockImplementation(async (items) => {
      if ('if_passphrase_hint_v1' in items) throw new Error('quota');
      return set(items);
    });

    await expect(
      handleCreateRootIdentity({
        type: 'CREATE_ROOT_IDENTITY',
        payload: { passphrase: 'correct horse battery staple', hint: 'horses' },
      }),
    ).resolves.toEqual({});
    spy.mockRestore();
  });
});
