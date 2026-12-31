import type { Browser } from 'wxt/browser';
import type {
  AddPasskeyMessage,
  BrowserImportSummary,
  CreateRootIdentityMessage,
  Divergence,
  DivergenceSecrets,
  ExportVaultBackupMessage,
  ExportVaultBackupResponse,
  GetDivergencesMessage,
  GetUndoActionMessage,
  ImportBackupMessage,
  ImportBrowserCsvMessage,
  MergeChange,
  PreviewBackupImportMessage,
  PreviewBrowserImportMessage,
  RemovePasskeyMessage,
  ResolveDivergencesMessage,
  RestoreVaultBackupMessage,
  RestoreVaultBackupResponse,
  RevealDivergenceMessage,
  UndoAction,
  UndoMergeMessage,
  VaultLockMessage,
  VaultStatusMessage,
  VaultStatusResponse,
  VaultUnlockMessage,
  VerifyPassphraseMessage,
} from '../../shared/messages';
import { writePassphraseHint } from '../../shared/passphraseHint';
import { assertExtensionPage } from '../extensionPageGuard';
import { log } from '../logging/handler';
import { flushPendingSubmissions } from '../policy/submissions';
import { assertConsentAccepted } from '../settings/consent';
import { exportVaultBackup, restoreVaultBackup } from './export';
import {
  importBackup,
  listDivergences,
  previewBackupImport,
  resolveDivergences,
  revealDivergence,
} from './importBackup';
import { importBrowserCsv, previewBrowserImport } from './importBrowserCsv';
import { addPasskey, removePasskey, verifyPassphrase } from './keyring';
import { createRootIdentity } from './setup';
import { undoLastMerge } from './snapshot';
import {
  getCachedUnlockKey,
  getPasskeyCredentialIds,
  isVaultFormatOutdated,
  readUndoState,
  vaultIndexExists,
} from './storage';
import { lockVault, unlockVault } from './unlock';

// vaultIndexExists(), not the old vaultBlobExists() -- a gap the tiering
// refactor's own Step 4 missed (this handler wasn't in that step's file
// list) and only surfaced as a real runtime test failure: createRootIdentity
// (Step 4) now writes the INDEX tier, so the old whole-blob key is never
// written anymore, and this would have permanently reported
// initialized: false for every vault ever created.
interface Context {
  sender: Browser.runtime.MessageSender;
}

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

// The vault is written by now: a hint that fails must not report it as failed.
async function saveHint(hint: string | undefined): Promise<void> {
  await writePassphraseHint(hint).catch((err) => {
    log('error', 'FormMask: failed to write the passphrase hint', err);
  });
}

export async function handleCreateRootIdentity(
  message: CreateRootIdentityMessage,
): Promise<Record<string, never>> {
  await assertConsentAccepted();
  await createRootIdentity(message.payload.passphrase);
  await saveHint(message.payload.hint);
  return {};
}

export async function handleVaultUnlock(
  message: VaultUnlockMessage,
): Promise<Record<string, never>> {
  await unlockVault(message.payload);
  // A failed flush keeps the entries for the next unlock.
  await flushPendingSubmissions().catch((err) => {
    log('error', 'FormMask: failed to write pending submissions', err);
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
  await assertConsentAccepted();
  await restoreVaultBackup(
    message.payload.bundle,
    message.payload.backupPassphrase,
    message.payload.newPassphrase,
  );
  await saveHint(undefined);
  return {};
}

export async function handlePreviewBackupImport(
  message: PreviewBackupImportMessage,
  ctx: Context,
): Promise<MergeChange[]> {
  assertExtensionPage(ctx.sender);
  return previewBackupImport(message.payload.bundle, message.payload.backupPassphrase);
}

export async function handleImportBackup(
  message: ImportBackupMessage,
  ctx: Context,
): Promise<void> {
  assertExtensionPage(ctx.sender);
  await importBackup(message.payload.bundle, message.payload.backupPassphrase);
}

export async function handlePreviewBrowserImport(
  message: PreviewBrowserImportMessage,
  ctx: Context,
): Promise<BrowserImportSummary> {
  assertExtensionPage(ctx.sender);
  return previewBrowserImport(message.payload.csv);
}

export async function handleImportBrowserCsv(
  message: ImportBrowserCsvMessage,
  ctx: Context,
): Promise<BrowserImportSummary> {
  assertExtensionPage(ctx.sender);
  return importBrowserCsv(message.payload.csv);
}

export async function handleGetDivergences(
  _message: GetDivergencesMessage,
  ctx: Context,
): Promise<Divergence[]> {
  assertExtensionPage(ctx.sender);
  return listDivergences();
}

export async function handleRevealDivergence(
  message: RevealDivergenceMessage,
  ctx: Context,
): Promise<DivergenceSecrets> {
  assertExtensionPage(ctx.sender);
  return revealDivergence(message.payload.id);
}

export async function handleResolveDivergences(
  message: ResolveDivergencesMessage,
  ctx: Context,
): Promise<void> {
  assertExtensionPage(ctx.sender);
  await resolveDivergences(message.payload.ids, message.payload.use);
}

export async function handleGetUndoAction(
  _message: GetUndoActionMessage,
  ctx: Context,
): Promise<UndoAction | null> {
  assertExtensionPage(ctx.sender);
  return (await readUndoState())?.action ?? null;
}

export async function handleUndoMerge(_message: UndoMergeMessage, ctx: Context): Promise<void> {
  assertExtensionPage(ctx.sender);
  await undoLastMerge();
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
