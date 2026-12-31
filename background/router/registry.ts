// Capability-scoped message router. Each message type is owned by
// exactly one capability -- a module that eventually owns a whole slice
// of background behavior. Attestto's own background script grew into a
// ~1,300-line switch over ~30 message-type strings before a mid-project
// refactor into a pattern like this one (docs/research/attestto-teardown.md
// §7-8) -- we start with the capability-scoped shape instead of retrofitting
// it later. Phase 1 only has real handlers for `formDetection` and
// `session`; `vault`/`identity`/`firewall` are named now so their message
// types land in the right place later without a reshuffle.

import type { Browser } from 'wxt/browser';
import type { ExtensionMessage } from '../../shared/messages';
import {
  handleAliasConnect,
  handleAliasDisconnect,
  handleAliasStatus,
  handleDisableAlias,
  handleGetAliases,
} from '../alias/handler';
import { assertExtensionPage } from '../extensionPageGuard';
import { handleInPageFillAll } from '../firewall/fillAll';
import { handleGetPendingRequest, handleSubmitFieldDecisions } from '../firewall/handler';
import { handleGetInPageFields, handleInPageFill } from '../firewall/inPage';
import { handleFormDetected, handleFormSubmitted } from '../formDetection/handler';
import { handleCreateServiceIdentity, handleGetServiceIdentity } from '../identity/handler';
import { handleClearLogs, handleGetLogs, handleRecordLogEntry } from '../logging/handler';
import {
  handleDeleteAllRecords,
  handleDeletePolicy,
  handleDeleteSiteRecords,
  handleGetAllExposure,
  handleGetPolicies,
  handleGetPrivacyLedger,
  handleSetDefaultBehaviour,
  handleSetHighTrustOrigin,
  handleSetPolicy,
} from '../policy/handler';
import { handleFieldsSubmitted, handleGetSubmissionHistory } from '../policy/submissions';
import { handleGetOriginState, handleGetSessionState } from '../session/handler';
import { handleGetAppSettings, handleSetAppSettings } from '../settings/handler';
import {
  handleConfirmPendingCredential,
  handleDeleteCredential,
  handleDiscardPendingCredential,
  handleFillCredential,
  handleGetCredential,
  handleGetPendingCredential,
  handleGetSavedLogins,
  handlePreviewCredentialFill,
  handleSaveCredential,
} from '../vault/credentials/handler';
import { handleGetSaveNotice, handleResolveSaveNotice } from '../vault/credentials/saveNotice';
import {
  handleAddPasskey,
  handleCreateRootIdentity,
  handleExportVaultBackup,
  handleGetDivergences,
  handleGetUndoAction,
  handleImportBackup,
  handleImportBrowserCsv,
  handlePreviewBackupImport,
  handlePreviewBrowserImport,
  handleRemovePasskey,
  handleResolveDivergences,
  handleRestoreVaultBackup,
  handleRevealDivergence,
  handleUndoMerge,
  handleVaultLock,
  handleVaultStatus,
  handleVaultUnlock,
  handleVerifyPassphrase,
} from '../vault/handler';
import {
  handleCreatePersona,
  handleDeleteCustomField,
  handleDeletePersona,
  handleGetPersonalData,
  handleRegeneratePersona,
  handleRenamePersona,
  handleSaveCustomField,
  handleSetDefaultPersona,
  handleSetPersonalData,
} from '../vault/personalData/handler';

export type Capability =
  | 'alias'
  | 'formDetection'
  | 'session'
  | 'vault'
  | 'identity'
  | 'firewall'
  | 'policy'
  | 'settings'
  | 'logging';

export interface HandlerContext {
  sender: Browser.runtime.MessageSender;
}

type Handler<M extends ExtensionMessage> = (message: M, ctx: HandlerContext) => Promise<unknown>;

// Partial: Phase 2's message types (shared/messages.ts) land in the union
// ahead of their handlers (M2-M7 build those). A type missing from this
// registry isn't a compile error -- dispatch.ts's `entry` check turns it
// into a runtime NOT_IMPLEMENTED response instead, so the message
// contract can be written and tested (M1) independently of the handlers
// that will eventually satisfy it.
type Registry = Partial<{
  [K in ExtensionMessage['type']]: {
    capability: Capability;
    handle: Handler<Extract<ExtensionMessage, { type: K }>>;
  };
}>;

export const registry: Registry = {
  ALIAS_STATUS: {
    capability: 'alias',
    handle: (message, ctx) => handleAliasStatus(message, ctx),
  },
  ALIAS_CONNECT: {
    capability: 'alias',
    handle: (message, ctx) => handleAliasConnect(message, ctx),
  },
  ALIAS_DISCONNECT: {
    capability: 'alias',
    handle: (message, ctx) => handleAliasDisconnect(message, ctx),
  },
  GET_ALIASES: {
    capability: 'alias',
    handle: (message, ctx) => handleGetAliases(message, ctx),
  },
  DISABLE_ALIAS: {
    capability: 'alias',
    handle: (message, ctx) => handleDisableAlias(message, ctx),
  },
  FORM_DETECTED: {
    capability: 'formDetection',
    handle: (message, ctx) => handleFormDetected(message, ctx),
  },
  FORM_SUBMITTED: {
    capability: 'formDetection',
    handle: (message, ctx) => handleFormSubmitted(message, ctx),
  },
  FIELDS_SUBMITTED: {
    capability: 'policy',
    handle: (message) => handleFieldsSubmitted(message),
  },
  GET_SUBMISSION_HISTORY: {
    capability: 'policy',
    handle: (message) => handleGetSubmissionHistory(message),
  },
  GET_SESSION_STATE: {
    capability: 'session',
    handle: (message) => handleGetSessionState(message),
  },
  GET_ORIGIN_STATE: {
    capability: 'session',
    handle: (message) => handleGetOriginState(message),
  },
  GET_PENDING_REQUEST: {
    capability: 'firewall',
    handle: (message) => handleGetPendingRequest(message),
  },
  SUBMIT_FIELD_DECISIONS: {
    capability: 'firewall',
    // It can write real data, so only the popup may send it (ADR-029).
    handle: async (message, ctx) => {
      assertExtensionPage(ctx.sender);
      return handleSubmitFieldDecisions(message);
    },
  },
  GET_IN_PAGE_FIELDS: {
    capability: 'firewall',
    handle: (message, ctx) => handleGetInPageFields(message, ctx),
  },
  IN_PAGE_FILL: {
    capability: 'firewall',
    handle: (message, ctx) => handleInPageFill(message, ctx),
  },
  IN_PAGE_FILL_ALL: {
    capability: 'firewall',
    handle: (message, ctx) => handleInPageFillAll(message, ctx),
  },
  VAULT_STATUS: {
    capability: 'vault',
    handle: (message) => handleVaultStatus(message),
  },
  CREATE_ROOT_IDENTITY: {
    capability: 'vault',
    handle: (message) => handleCreateRootIdentity(message),
  },
  VAULT_UNLOCK: {
    capability: 'vault',
    handle: (message) => handleVaultUnlock(message),
  },
  VAULT_LOCK: {
    capability: 'vault',
    handle: (message) => handleVaultLock(message),
  },
  VERIFY_PASSPHRASE: {
    capability: 'vault',
    handle: (message) => handleVerifyPassphrase(message),
  },
  ADD_PASSKEY: {
    capability: 'vault',
    handle: (message) => handleAddPasskey(message),
  },
  REMOVE_PASSKEY: {
    capability: 'vault',
    handle: (message) => handleRemovePasskey(message),
  },
  GET_SERVICE_IDENTITY: {
    capability: 'identity',
    handle: (message) => handleGetServiceIdentity(message),
  },
  CREATE_SERVICE_IDENTITY: {
    capability: 'identity',
    handle: (message) => handleCreateServiceIdentity(message),
  },
  GET_PERSONAL_DATA: {
    capability: 'vault',
    handle: (message) => handleGetPersonalData(message),
  },
  SET_PERSONAL_DATA: {
    capability: 'vault',
    handle: (message) => handleSetPersonalData(message),
  },
  SAVE_CUSTOM_FIELD: {
    capability: 'vault',
    handle: (message, ctx) => handleSaveCustomField(message, ctx),
  },
  DELETE_CUSTOM_FIELD: {
    capability: 'vault',
    handle: (message, ctx) => handleDeleteCustomField(message, ctx),
  },
  CREATE_PERSONA: {
    capability: 'vault',
    handle: (message, ctx) => handleCreatePersona(message, ctx),
  },
  RENAME_PERSONA: {
    capability: 'vault',
    handle: (message, ctx) => handleRenamePersona(message, ctx),
  },
  REGENERATE_PERSONA: {
    capability: 'vault',
    handle: (message, ctx) => handleRegeneratePersona(message, ctx),
  },
  DELETE_PERSONA: {
    capability: 'vault',
    handle: (message, ctx) => handleDeletePersona(message, ctx),
  },
  SET_DEFAULT_PERSONA: {
    capability: 'vault',
    handle: (message, ctx) => handleSetDefaultPersona(message, ctx),
  },
  GET_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleGetCredential(message),
  },
  SAVE_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleSaveCredential(message),
  },
  DELETE_CREDENTIAL: {
    capability: 'vault',
    handle: (message, ctx) => handleDeleteCredential(message, ctx),
  },
  GET_SAVED_LOGINS: {
    capability: 'vault',
    handle: (message, ctx) => handleGetSavedLogins(message, ctx),
  },
  DELETE_SITE_RECORDS: {
    capability: 'policy',
    handle: (message, ctx) => handleDeleteSiteRecords(message, ctx),
  },
  DELETE_ALL_RECORDS: {
    capability: 'policy',
    handle: (message, ctx) => handleDeleteAllRecords(message, ctx),
  },
  GET_PENDING_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleGetPendingCredential(message),
  },
  CONFIRM_PENDING_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleConfirmPendingCredential(message),
  },
  DISCARD_PENDING_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleDiscardPendingCredential(message),
  },
  GET_SAVE_NOTICE: {
    capability: 'vault',
    handle: (message, ctx) => handleGetSaveNotice(message, ctx),
  },
  RESOLVE_SAVE_NOTICE: {
    capability: 'vault',
    handle: (message, ctx) => handleResolveSaveNotice(message, ctx),
  },
  FILL_CREDENTIAL: {
    capability: 'vault',
    handle: (message) => handleFillCredential(message),
  },
  PREVIEW_CREDENTIAL_FILL: {
    capability: 'vault',
    handle: (message) => handlePreviewCredentialFill(message),
  },
  EXPORT_VAULT_BACKUP: {
    capability: 'vault',
    handle: (message) => handleExportVaultBackup(message),
  },
  RESTORE_VAULT_BACKUP: {
    capability: 'vault',
    handle: (message) => handleRestoreVaultBackup(message),
  },
  PREVIEW_BACKUP_IMPORT: {
    capability: 'vault',
    handle: (message, ctx) => handlePreviewBackupImport(message, ctx),
  },
  IMPORT_BACKUP: {
    capability: 'vault',
    handle: (message, ctx) => handleImportBackup(message, ctx),
  },
  PREVIEW_BROWSER_IMPORT: {
    capability: 'vault',
    handle: (message, ctx) => handlePreviewBrowserImport(message, ctx),
  },
  IMPORT_BROWSER_CSV: {
    capability: 'vault',
    handle: (message, ctx) => handleImportBrowserCsv(message, ctx),
  },
  GET_DIVERGENCES: {
    capability: 'vault',
    handle: (message, ctx) => handleGetDivergences(message, ctx),
  },
  REVEAL_DIVERGENCE: {
    capability: 'vault',
    handle: (message, ctx) => handleRevealDivergence(message, ctx),
  },
  RESOLVE_DIVERGENCES: {
    capability: 'vault',
    handle: (message, ctx) => handleResolveDivergences(message, ctx),
  },
  GET_UNDO_ACTION: {
    capability: 'vault',
    handle: (message, ctx) => handleGetUndoAction(message, ctx),
  },
  UNDO_MERGE: {
    capability: 'vault',
    handle: (message, ctx) => handleUndoMerge(message, ctx),
  },
  GET_POLICIES: {
    capability: 'policy',
    handle: (message) => handleGetPolicies(message),
  },
  SET_POLICY: {
    capability: 'policy',
    handle: (message) => handleSetPolicy(message),
  },
  DELETE_POLICY: {
    capability: 'policy',
    handle: (message) => handleDeletePolicy(message),
  },
  SET_DEFAULT_BEHAVIOUR: {
    capability: 'policy',
    handle: (message, ctx) => handleSetDefaultBehaviour(message, ctx),
  },
  SET_HIGH_TRUST_ORIGIN: {
    capability: 'policy',
    handle: (message) => handleSetHighTrustOrigin(message),
  },
  GET_PRIVACY_LEDGER: {
    capability: 'policy',
    handle: (message) => handleGetPrivacyLedger(message),
  },
  GET_ALL_EXPOSURE: {
    capability: 'policy',
    handle: (message) => handleGetAllExposure(message),
  },
  GET_APP_SETTINGS: {
    capability: 'settings',
    handle: (message) => handleGetAppSettings(message),
  },
  SET_APP_SETTINGS: {
    capability: 'settings',
    handle: (message, ctx) => handleSetAppSettings(message, ctx),
  },
  GET_LOGS: {
    capability: 'logging',
    handle: (message) => handleGetLogs(message),
  },
  CLEAR_LOGS: {
    capability: 'logging',
    handle: (message) => handleClearLogs(message),
  },
  RECORD_LOG_ENTRY: {
    capability: 'logging',
    handle: (message) => handleRecordLogEntry(message),
  },
};
