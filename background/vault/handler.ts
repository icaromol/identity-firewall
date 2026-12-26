import type {
  AddPasskeyMessage,
  CreateRootIdentityMessage,
  ExportVaultBackupMessage,
  ExportVaultBackupResponse,
  RemovePasskeyMessage,
  RestoreVaultBackupMessage,
  RestoreVaultBackupResponse,
  VaultLockMessage,
  VaultStatusMessage,
  VaultStatusResponse,
  VaultUnlockMessage,
  VerifyPassphraseMessage,
} from '../../shared/messages';
import { log } from '../logging/handler';
import { flushPendingSubmissions } from '../policy/submissions';
import { exportVaultBackup, restoreVaultBackup } from './export';
import { addPasskey, removePasskey, verifyPassphrase } from './keyring';
import { createRootIdentity } from './setup';
import {
  getCachedUnlockKey,
  getPasskeyCredentialIds,
  isVaultFormatOutdated,
  vaultIndexExists,
} from './storage';
import { lockVault, unlockVault } from './unlock';

// vaultIndexExists(), not the old vaultBlobExists() -- a gap the tiering
// refactor's own Step 4 missed (this handler wasn't in that step's file
// list) and only surfaced as a real runtime test failure: createRootIdentity
// (Step 4) now writes the INDEX tier, so the old whole-blob key is never
// written anymore, and this would have permanently reported
// initialized: false for every vault ever created.
export async function handleVaultStatus(
  _message: VaultStatusMessage,
): Promise<VaultStatusResponse> {
  const [initialized, cachedKey, outdated, passkeyCredentialIds] = await Promise.all([
    vaultIndexExists(),
    getCachedUnlockKey(),
    isVaultFormatOutdated(),
    getPasskeyCredentialIds(),
  ]);
  return { initialized, locked: cachedKey === null, outdated, passkeyCredentialIds };
}

export async function handleCreateRootIdentity(
  message: CreateRootIdentityMessage,
): Promise<Record<string, never>> {
  await createRootIdentity(message.payload.passphrase);
  return {};
}

export async function handleVaultUnlock(
  message: VaultUnlockMessage,
): Promise<Record<string, never>> {
  await unlockVault(message.payload);
  // A failed flush keeps the entries for the next unlock.
  await flushPendingSubmissions().catch((err) => {
    log('error', 'Identity Firewall: failed to write pending submissions', err);
  });
  return {};
}

export async function handleVaultLock(_message: VaultLockMessage): Promise<Record<string, never>> {
  await lockVault();
  return {};
}

export async function handleExportVaultBackup(
  message: ExportVaultBackupMessage,
): Promise<ExportVaultBackupResponse> {
  return exportVaultBackup(message.payload.backupPassphrase);
}

export async function handleRestoreVaultBackup(
  message: RestoreVaultBackupMessage,
): Promise<RestoreVaultBackupResponse> {
  await restoreVaultBackup(
    message.payload.bundle,
    message.payload.backupPassphrase,
    message.payload.newPassphrase,
  );
  return {};
}

export async function handleVerifyPassphrase(
  message: VerifyPassphraseMessage,
): Promise<Record<string, never>> {
  await verifyPassphrase(message.payload.passphrase);
  return {};
}

export async function handleAddPasskey(message: AddPasskeyMessage): Promise<Record<string, never>> {
  const { passphrase, credentialId, prfOutputB64 } = message.payload;
  await addPasskey(passphrase, { credentialId, prfOutputB64 });
  return {};
}

export async function handleRemovePasskey(
  message: RemovePasskeyMessage,
): Promise<Record<string, never>> {
  await removePasskey(message.payload.passphrase, message.payload.credentialId);
  return {};
}
