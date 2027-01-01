// Message contract. Every message crossing content script / background /
// popup boundaries is validated with Zod, not just typed -- see
// docs/browser-architecture.md's tech-stack table. A message that fails
// validation is rejected at the router boundary (background/router/
// dispatch.ts, M3), before any handler runs.
//
// Phase 1 shipped three types (FORM_DETECTED, GET_SESSION_STATE,
// GET_ORIGIN_STATE). Phase 2 (M1) adds the 13 vault/identity message
// types below, additively, to the same discriminated union -- see
// docs/plans/phase-2-local-identity-vault.md. CLASSIFY_FIELDS,
// POLICY_DECISION, etc. still belong to Phase 3/4 and aren't here yet.

import { z } from 'zod';
import { CONNECTABLE_PROVIDERS, type ConnectableProvider } from './aliasProviders';
import { MAX_CSV_BYTES, type SkippedRow } from './browserCsv';
import { sanitizeLabel } from './label';
import { hintHoldsPassphrase, MAX_HINT_LENGTH } from './passphraseHint';
import type { AppSettings } from './settings';
import { AppSettingsSchema } from './settings';
import type {
  CredentialRecord,
  DefaultBehaviour,
  PersonalData,
  PersonalDataFieldName,
  PersonaRef,
  PolicyAction,
  PolicyRule,
  PrivacyLedgerEntry,
  ResponseType,
  ServiceIdentityMeta,
  SubmissionEntry,
} from './vault-schema';
import {
  Argon2ParamsSchema,
  CredentialRecordSchema,
  CustomFieldSchema,
  DefaultBehaviourSchema,
  PersonalDataFieldNameSchema,
  PersonalDataPatchSchema,
  PersonaSchema,
  PolicyRuleSchema,
  PolicyScopeSchema,
  ResponseTypeSchema,
  SensitivityLevelSchema,
} from './vault-schema';

const LabelSchema = z.string().transform(sanitizeLabel);

export const MAX_SELECT_OPTIONS = 400;
export const SelectOptionSchema = z.object({ value: z.string(), label: z.string() });
export type SelectOption = z.infer<typeof SelectOptionSchema>;

export const DetectedFieldSchema = z.object({
  tagName: z.enum(['input', 'textarea', 'select']),
  type: z.string().nullable(), // input.type; null for textarea/select
  name: z.string().nullable(),
  id: z.string().nullable(),
  required: z.boolean(),
  // Raw autocomplete attribute (e.g. 'email', 'tel', 'bday') -- still
  // structural extraction, not semantic judgment: it's a literal HTML
  // attribute, same category as type/name/id. Phase 3's Field Classifier
  // (background/firewall/classifier.ts) is what actually interprets it.
  autocomplete: z.string().nullable(),
  // What the page calls the field -- at detection, and for a submitted password.
  label: LabelSchema.optional(),
  // A <select>'s choices, only reported at detection: a fill picks one of them.
  options: z.array(SelectOptionSchema).max(MAX_SELECT_OPTIONS).optional(),
  // Disabled, ticked, chosen or typed into: nothing is left for the user to do.
  // Only the fill-all button reports it, and never the value itself.
  settled: z.boolean().optional(),
});
export type DetectedField = z.infer<typeof DetectedFieldSchema>;

export const DetectedFormSchema = z.object({
  formIndex: z.number(), // position within document.forms
  action: z.string().nullable(),
  method: z.string().nullable(),
  fields: z.array(DetectedFieldSchema),
});
export type DetectedForm = z.infer<typeof DetectedFormSchema>;

// background/firewall/classifier.ts's output shape (Phase 3) -- lives here,
// not in that background module, so the message contract (GET_PENDING_REQUEST
// below) can reference it without background/ importing into shared/ or
// vice versa, matching how DetectedField/DetectedForm above already work.
export const ClassifiedFieldSchema = DetectedFieldSchema.extend({
  fieldType: PersonalDataFieldNameSchema.nullable(),
  // A single full-name or address field holds several profile fields at once:
  // all of them, with fieldType the first. Absent for a field of one type.
  parts: z.array(PersonalDataFieldNameSchema).min(2).optional(),
  // The user's own custom field this field matched (ADR-026). fieldType is null.
  customField: CustomFieldSchema.pick({ id: true, label: true }).optional(),
  sensitivity: SensitivityLevelSchema.nullable(),
  apparentlyRequired: z.boolean(),
});
export type ClassifiedField = z.infer<typeof ClassifiedFieldSchema>;

export const ClassifiedFormSchema = z.object({
  formIndex: z.number(),
  action: z.string().nullable(),
  method: z.string().nullable(),
  fields: z.array(ClassifiedFieldSchema),
});
export type ClassifiedForm = z.infer<typeof ClassifiedFormSchema>;

// --- Content script -> Background ---
export const FormDetectedMessageSchema = z.object({
  type: z.literal('FORM_DETECTED'),
  payload: z.object({
    origin: z.string(), // canonical origin, see shared/origin.ts
    url: z.string(),
    detectedAt: z.number(), // epoch ms
    forms: z.array(DetectedFormSchema),
  }),
});
export type FormDetectedMessage = z.infer<typeof FormDetectedMessageSchema>;

// Phase 5 M4 -- a DetectedField plus the LIVE value it held at the moment
// a form was submitted. Deliberately a separate schema from DetectedField
// rather than adding an optional `value` there -- FORM_DETECTED's fields
// are structural-only by design (Phase 1's own scope boundary: "no
// semantic classification, no required/optional trust judgment," and
// certainly no VALUES), and this is the one, narrow exception where a
// value crosses the content-script boundary at all, only ever for a
// password-bearing form's own fields, only at submit time.
export const SubmittedFieldSchema = DetectedFieldSchema.extend({
  value: z.string(),
});
export type SubmittedField = z.infer<typeof SubmittedFieldSchema>;

// Sent only for a form the content script's own cheap check found at
// least one type="password" field on (content/formDetection.ts) --
// minimization: an ordinary form's submitted values are never reported at
// all. background/firewall/loginDetector.ts re-runs its own detection
// against the structural half of these fields (value stripped) rather
// than trusting a content-script-side classification, the same
// content-extracts/background-interprets boundary FORM_DETECTED already
// keeps.
export const FormSubmittedMessageSchema = z.object({
  type: z.literal('FORM_SUBMITTED'),
  payload: z.object({
    origin: z.string(),
    formIndex: z.number(),
    fields: z.array(SubmittedFieldSchema),
    at: z.number().optional(),
  }),
});
export type FormSubmittedMessage = z.infer<typeof FormSubmittedMessageSchema>;

// Every submit, any form: field labels and data types, never values (ADR-021).
export const MAX_SUBMITTED_FIELDS = 200;
export const FieldsSubmittedMessageSchema = z.object({
  type: z.literal('FIELDS_SUBMITTED'),
  payload: z.object({
    origin: z.string(),
    at: z.number().optional(),
    fields: z
      .array(
        z.object({
          label: LabelSchema,
          filledByExtension: z.boolean(),
          dataType: PersonalDataFieldNameSchema.nullable(),
        }),
      )
      .max(MAX_SUBMITTED_FIELDS),
  }),
});
export type FieldsSubmittedMessage = z.infer<typeof FieldsSubmittedMessageSchema>;

export const GetSubmissionHistoryMessageSchema = z.object({
  type: z.literal('GET_SUBMISSION_HISTORY'),
  payload: z.object({ origin: z.string() }),
});
export type GetSubmissionHistoryMessage = z.infer<typeof GetSubmissionHistoryMessageSchema>;
export type GetSubmissionHistoryResponse = SubmissionEntry[];

// The buttons beside each field (ADR-029). Accepted only from a content script
// in the top frame of a tab showing `origin`.
// No Real: a real value is only written from the toolbar button's popup (ADR-029).
export const InPageChoiceSchema = z.enum(['alias', 'synthetic', 'persona']);
export type InPageChoice = z.infer<typeof InPageChoiceSchema>;

export const GetInPageFieldsMessageSchema = z.object({
  type: z.literal('GET_IN_PAGE_FIELDS'),
  payload: z.object({ origin: z.string(), forms: z.array(DetectedFormSchema) }),
});
export type GetInPageFieldsMessage = z.infer<typeof GetInPageFieldsMessageSchema>;

export interface InPageField {
  formIndex: number;
  key: string; // shared/fieldKey.ts's getFieldKey
  // Empty while the vault is locked.
  choices: InPageChoice[];
  // Which data this is, and its name for the menu. Never a value.
  data: string;
  name: string;
  // The identity ID fills from; null: the user picks one.
  personaId: string | null;
}
// Drawn only in the closed shadow root: the page never sees the identities.
export interface GetInPageFieldsResponse {
  vault: 'missing' | 'locked' | 'unlocked';
  fields: InPageField[];
  personas: PersonaRef[];
}

// The form as the page has it now: it may have been added after load.
export const InPageFillMessageSchema = z.object({
  type: z.literal('IN_PAGE_FILL'),
  payload: z.object({
    origin: z.string(),
    form: DetectedFormSchema,
    key: z.string(),
    // What the menu named: a field that now reads as other data is refused.
    data: z.string(),
    choice: InPageChoiceSchema,
    personaId: z.string().min(1).optional(),
  }),
});
export type InPageFillMessage = z.infer<typeof InPageFillMessageSchema>;

export interface InPageFillResponse {
  filled: boolean;
  aliasError?: string;
}

// The button at the top of a form (ADR-030): fills what the popup would preselect.
export const InPageFillAllMessageSchema = z.object({
  type: z.literal('IN_PAGE_FILL_ALL'),
  payload: z.object({
    origin: z.string(),
    form: DetectedFormSchema,
    // The identity the user picked for the fields answered with ID that have none.
    personaId: z.string().min(1).optional(),
  }),
});
export type InPageFillAllMessage = z.infer<typeof InPageFillAllMessageSchema>;

// Field labels only, never a value.
export interface InPageFillAllResponse {
  filled: string[];
  failed: string[];
  byHand: string[];
  aliasError?: string;
  /** Left empty: the answer is real data, which no button in the page writes. */
  useIcon: string[];
  /** Nothing was filled: a field answered with ID needs the user to pick the identity. */
  choosePersona?: boolean;
}

export const NO_PERSONA = 'Choose the identity to fill the fields answered with ID.';

// --- Popup -> Background ---
export const GetSessionStateMessageSchema = z.object({
  type: z.literal('GET_SESSION_STATE'),
  payload: z.object({}).optional(),
});
export type GetSessionStateMessage = z.infer<typeof GetSessionStateMessageSchema>;

export const GetOriginStateMessageSchema = z.object({
  type: z.literal('GET_ORIGIN_STATE'),
  payload: z.object({ origin: z.string() }),
});
export type GetOriginStateMessage = z.infer<typeof GetOriginStateMessageSchema>;

// --- Popup -> Background: FormMask (Phase 3) ---
// Deliberately a separate message type from GET_ORIGIN_STATE above rather
// than overloading it -- GET_ORIGIN_STATE serves the lightweight "sites
// visited this session" list, this serves the approval UI's full
// classified-field view, a different purpose with a much richer response.
export const GetPendingRequestMessageSchema = z.object({
  type: z.literal('GET_PENDING_REQUEST'),
  payload: z.object({ origin: z.string() }),
});
export type GetPendingRequestMessage = z.infer<typeof GetPendingRequestMessageSchema>;

// tabId travels explicitly in the payload, not read off the sender --
// this message originates in the POPUP (an extension page with no tab of
// its own), not a content script, so HandlerContext.sender.tab would be
// undefined. The popup captures the active tab's id itself (the same
// browser.tabs.query() call it already needs for GET_PENDING_REQUEST's
// origin) and passes it through so the handler knows which tab's content
// script to relay AUTOFILL_FIELDS to.
export const SubmitFieldDecisionsMessageSchema = z.object({
  type: z.literal('SUBMIT_FIELD_DECISIONS'),
  payload: z.object({
    origin: z.string(),
    tabId: z.number(),
    formIndex: z.number(),
    decisions: z.record(z.string(), ResponseTypeSchema), // keyed by shared/fieldKey.ts's getFieldKey
    // The custom field the popup showed for each key; absent for a profile field.
    customFieldIds: z.record(z.string(), z.string()).optional(),
    // The identity of each key answered with ID.
    personaIds: z.record(z.string(), z.string()).optional(),
  }),
});
export type SubmitFieldDecisionsMessage = z.infer<typeof SubmitFieldDecisionsMessageSchema>;

// --- Background -> Content script (Phase 3 M5) ---
// Sent via browser.tabs.sendMessage(tabId, ...), never through
// background/router/dispatch.ts's own browser.runtime.onMessage listener
// (that listener only ever receives content-script/popup -> background
// traffic) -- entrypoints/content.ts validates and handles this itself.
// Only fields that resolved to a non-null value are present here -- a
// Deny decision is simply absent, not included with a null/empty value.
export const AutofillFieldsMessageSchema = z.object({
  type: z.literal('AUTOFILL_FIELDS'),
  payload: z.object({
    formIndex: z.number(),
    values: z.record(z.string(), z.string()), // keyed by shared/fieldKey.ts's getFieldKey
    // A fill the user asked for may scroll to a field before checking it.
    userClicked: z.boolean().optional(),
    // The site these values are for; a page of another origin ignores them.
    origin: z.string().optional(),
  }),
});
export type AutofillFieldsMessage = z.infer<typeof AutofillFieldsMessageSchema>;

// --- Popup -> Background: Policy Engine (Phase 4) ---
export const GetPoliciesMessageSchema = z.object({
  type: z.literal('GET_POLICIES'),
  payload: z.object({}).optional(),
});
export type GetPoliciesMessage = z.infer<typeof GetPoliciesMessageSchema>;

// Upsert by (scope, fieldType) -- background/policy/storage.ts's setPolicy
// replaces any existing rule occupying that same slot rather than
// appending a duplicate.
export const SetPolicyMessageSchema = z.object({
  type: z.literal('SET_POLICY'),
  payload: PolicyRuleSchema,
});
export type SetPolicyMessage = z.infer<typeof SetPolicyMessageSchema>;

export const DeletePolicyMessageSchema = z.object({
  type: z.literal('DELETE_POLICY'),
  payload: z.object({ scope: PolicyScopeSchema, fieldType: PersonalDataFieldNameSchema }),
});
export type DeletePolicyMessage = z.infer<typeof DeletePolicyMessageSchema>;

export const SetDefaultBehaviourMessageSchema = z.object({
  type: z.literal('SET_DEFAULT_BEHAVIOUR'),
  payload: z.object({ defaultBehaviour: DefaultBehaviourSchema }),
});
export type SetDefaultBehaviourMessage = z.infer<typeof SetDefaultBehaviourMessageSchema>;

// tabId travels in the payload for the same reason SUBMIT_FIELD_DECISIONS's
// does (see that schema's own comment) -- this message also originates in
// the popup, and the handler re-verifies the tab is still showing `origin`
// before acting, a /code-review finding: without it, a stale cached
// origin (the tab navigated away while the popup stayed open) could mark
// or unmark safe-mode for the wrong site.
export const SetHighTrustOriginMessageSchema = z.object({
  type: z.literal('SET_HIGH_TRUST_ORIGIN'),
  payload: z.object({ origin: z.string(), tabId: z.number(), isHighTrust: z.boolean() }),
});
export type SetHighTrustOriginMessage = z.infer<typeof SetHighTrustOriginMessageSchema>;

// "What does this site know about me?" (privacy-model.md) -- returns
// every PrivacyLedgerEntry recorded for one origin, most recent last
// (append-only, same order recordDisclosure writes them in).
export const GetPrivacyLedgerMessageSchema = z.object({
  type: z.literal('GET_PRIVACY_LEDGER'),
  payload: z.object({ origin: z.string() }),
});
export type GetPrivacyLedgerMessage = z.infer<typeof GetPrivacyLedgerMessageSchema>;

// The Options page's "Who knows what about me" tab, which has no single
// active-tab origin to scope by. No payload: it lists every site at once.
export const GetAllExposureMessageSchema = z.object({
  type: z.literal('GET_ALL_EXPOSURE'),
});
export type GetAllExposureMessage = z.infer<typeof GetAllExposureMessageSchema>;

// --- Popup / Dashboard -> Background: e-mail aliases (ADR-023) ---
export const AliasStatusMessageSchema = z.object({ type: z.literal('ALIAS_STATUS') });
export type AliasStatusMessage = z.infer<typeof AliasStatusMessageSchema>;

export const AliasConnectMessageSchema = z.object({
  type: z.literal('ALIAS_CONNECT'),
  payload: z.object({
    provider: z.enum(CONNECTABLE_PROVIDERS),
    // Printable ASCII only: it goes into a request header.
    apiKey: z.string().regex(/^[\x21-\x7e]+$/),
  }),
});
export type AliasConnectMessage = z.infer<typeof AliasConnectMessageSchema>;

export const AliasDisconnectMessageSchema = z.object({ type: z.literal('ALIAS_DISCONNECT') });
export type AliasDisconnectMessage = z.infer<typeof AliasDisconnectMessageSchema>;

export const GetAliasesMessageSchema = z.object({ type: z.literal('GET_ALIASES') });
export type GetAliasesMessage = z.infer<typeof GetAliasesMessageSchema>;

export const DisableAliasMessageSchema = z.object({
  type: z.literal('DISABLE_ALIAS'),
  payload: z.object({ origin: z.string() }),
});
export type DisableAliasMessage = z.infer<typeof DisableAliasMessageSchema>;

export interface AliasStatus {
  connected: boolean;
  provider: ConnectableProvider | null;
  plan: string | null;
  domain: string | null;
}

export interface SiteAlias {
  origin: string;
  email: string;
  active: boolean;
  // The service that made it: only that service can disable it.
  provider: string;
}

// --- Popup -> Background: vault unlock ---
export const UnlockInputSchema = z.discriminatedUnion('unlockMethod', [
  z.object({
    unlockMethod: z.literal('passkey'),
    prfOutputB64: z.string(),
    credentialId: z.string(),
    rpId: z.string(),
  }),
  z.object({
    unlockMethod: z.literal('passphrase'),
    passphrase: z.string(),
  }),
]);
export type UnlockInput = z.infer<typeof UnlockInputSchema>;

// Applies only where a passphrase is CHOSEN. Unlocking a vault or decrypting
// a backup must keep accepting whatever was chosen before this minimum.
export const MIN_PASSPHRASE_LENGTH = 12;
const NewPassphraseSchema = z.string().min(MIN_PASSPHRASE_LENGTH);

// --- Popup -> Background: vault lifecycle ---
export const VaultStatusMessageSchema = z.object({
  type: z.literal('VAULT_STATUS'),
  payload: z.object({}).optional(),
});
export type VaultStatusMessage = z.infer<typeof VaultStatusMessageSchema>;

export const CreateRootIdentityMessageSchema = z.object({
  type: z.literal('CREATE_ROOT_IDENTITY'),
  // A vault is always created with a passphrase; a passkey is added after (ADR-022).
  payload: z
    .object({
      passphrase: NewPassphraseSchema,
      // Stored unencrypted, to be read while the vault is locked.
      hint: z.string().max(MAX_HINT_LENGTH).optional(),
    })
    .refine(({ hint, passphrase }) => !hint || !hintHoldsPassphrase(hint, passphrase), {
      message: 'The hint must not contain the passphrase.',
    }),
});
export type CreateRootIdentityMessage = z.infer<typeof CreateRootIdentityMessageSchema>;

export const VaultUnlockMessageSchema = z.object({
  type: z.literal('VAULT_UNLOCK'),
  payload: UnlockInputSchema,
});
export type VaultUnlockMessage = z.infer<typeof VaultUnlockMessageSchema>;

// Passphrase check that never unlocks, run before the WebAuthn ceremony.
export const VerifyPassphraseMessageSchema = z.object({
  type: z.literal('VERIFY_PASSPHRASE'),
  payload: z.object({ passphrase: z.string() }),
});
export type VerifyPassphraseMessage = z.infer<typeof VerifyPassphraseMessageSchema>;

// Both re-prove the passphrase: the background checks it, not just the UI.
export const AddPasskeyMessageSchema = z.object({
  type: z.literal('ADD_PASSKEY'),
  payload: z.object({
    passphrase: z.string(),
    credentialId: z.string(),
    prfOutputB64: z.string(),
  }),
});
export type AddPasskeyMessage = z.infer<typeof AddPasskeyMessageSchema>;

export const RemovePasskeyMessageSchema = z.object({
  type: z.literal('REMOVE_PASSKEY'),
  payload: z.object({ passphrase: z.string(), credentialId: z.string() }),
});
export type RemovePasskeyMessage = z.infer<typeof RemovePasskeyMessageSchema>;

export const VaultLockMessageSchema = z.object({
  type: z.literal('VAULT_LOCK'),
  payload: z.object({}).optional(),
});
export type VaultLockMessage = z.infer<typeof VaultLockMessageSchema>;

// --- Popup -> Background: Service Identity ---
export const GetServiceIdentityMessageSchema = z.object({
  type: z.literal('GET_SERVICE_IDENTITY'),
  payload: z.object({ origin: z.string() }),
});
export type GetServiceIdentityMessage = z.infer<typeof GetServiceIdentityMessageSchema>;

export const CreateServiceIdentityMessageSchema = z.object({
  type: z.literal('CREATE_SERVICE_IDENTITY'),
  payload: z.object({ origin: z.string() }),
});
export type CreateServiceIdentityMessage = z.infer<typeof CreateServiceIdentityMessageSchema>;

// --- Popup -> Background: Personal Data ---
export const GetPersonalDataMessageSchema = z.object({
  type: z.literal('GET_PERSONAL_DATA'),
  payload: z.object({}).optional(),
});
export type GetPersonalDataMessage = z.infer<typeof GetPersonalDataMessageSchema>;

export const SetPersonalDataMessageSchema = z.object({
  type: z.literal('SET_PERSONAL_DATA'),
  // Patch-style update, not a full overwrite -- no .partial() needed since
  // every PersonalDataSchema field is already .optional().
  payload: PersonalDataPatchSchema,
});
export type SetPersonalDataMessage = z.infer<typeof SetPersonalDataMessageSchema>;

// Without an id, a new custom field is created.
export const SaveCustomFieldMessageSchema = z.object({
  type: z.literal('SAVE_CUSTOM_FIELD'),
  payload: CustomFieldSchema.extend({ id: z.string().min(1).optional() }),
});
export type SaveCustomFieldMessage = z.infer<typeof SaveCustomFieldMessageSchema>;

export const DeleteCustomFieldMessageSchema = z.object({
  type: z.literal('DELETE_CUSTOM_FIELD'),
  payload: z.object({ id: z.string().min(1) }),
});
export type DeleteCustomFieldMessage = z.infer<typeof DeleteCustomFieldMessageSchema>;

// --- Options page -> Background: Identities (personas) ---
const PersonaIdSchema = z.object({ id: z.string().min(1) });

export const CreatePersonaMessageSchema = z.object({
  type: z.literal('CREATE_PERSONA'),
  payload: PersonaSchema.pick({ name: true, country: true }),
});
export type CreatePersonaMessage = z.infer<typeof CreatePersonaMessageSchema>;

export const RenamePersonaMessageSchema = z.object({
  type: z.literal('RENAME_PERSONA'),
  payload: PersonaSchema.pick({ id: true, name: true }),
});
export type RenamePersonaMessage = z.infer<typeof RenamePersonaMessageSchema>;

export const RegeneratePersonaMessageSchema = z.object({
  type: z.literal('REGENERATE_PERSONA'),
  payload: PersonaIdSchema,
});
export type RegeneratePersonaMessage = z.infer<typeof RegeneratePersonaMessageSchema>;

export const DeletePersonaMessageSchema = z.object({
  type: z.literal('DELETE_PERSONA'),
  payload: PersonaIdSchema,
});
export type DeletePersonaMessage = z.infer<typeof DeletePersonaMessageSchema>;

// A null id: always ask which identity.
export const SetDefaultPersonaMessageSchema = z.object({
  type: z.literal('SET_DEFAULT_PERSONA'),
  payload: z.object({ id: z.string().min(1).nullable() }),
});
export type SetDefaultPersonaMessage = z.infer<typeof SetDefaultPersonaMessageSchema>;

// --- Options page -> Background: App settings (Phase 7 Part A) ---
// Deliberately separate from Personal Data/Credentials above -- see
// shared/settings.ts's own header comment on the module boundary this
// mirrors in background/settings/.
export const GetAppSettingsMessageSchema = z.object({
  type: z.literal('GET_APP_SETTINGS'),
  payload: z.object({}).optional(),
});
export type GetAppSettingsMessage = z.infer<typeof GetAppSettingsMessageSchema>;

export const SetAppSettingsMessageSchema = z.object({
  type: z.literal('SET_APP_SETTINGS'),
  // Patch-style, matching SET_PERSONAL_DATA's own convention -- a key
  // omitted from payload leaves the stored value untouched.
  payload: AppSettingsSchema.partial(),
});
export type SetAppSettingsMessage = z.infer<typeof SetAppSettingsMessageSchema>;

// A local, bounded dev-log (background/logging/) -- defined here, not in
// background/logging/storage.ts, matching every other response shape in
// this file (VaultStatusResponse, PersonalData): shared/ is the one
// direction background/ and the frontend both import FROM, never the
// reverse.
//
// Schema-first (not a bare TS union) because RECORD_LOG_ENTRY below is an
// incoming message from a content script -- an untrusted-ish boundary
// compared to every other log() call site, which are all developer-authored
// strings inside background/ -- and needs real Zod validation, matching
// every other message payload in this file.
export const LogLevelSchema = z.enum(['debug', 'info', 'error']);
export type LogLevel = z.infer<typeof LogLevelSchema>;
export interface LogEntry {
  timestamp: number;
  level: LogLevel;
  message: string;
  // Serialized to a plain string up front -- an arbitrary Error object or
  // response payload doesn't reliably round-trip through
  // browser.storage.local the way a plain string does.
  detail?: string;
}

export const GetLogsMessageSchema = z.object({
  type: z.literal('GET_LOGS'),
  payload: z.object({}).optional(),
});
export type GetLogsMessage = z.infer<typeof GetLogsMessageSchema>;

export const ClearLogsMessageSchema = z.object({
  type: z.literal('CLEAR_LOGS'),
  payload: z.object({}).optional(),
});
export type ClearLogsMessage = z.infer<typeof ClearLogsMessageSchema>;

// content/log.ts's reportLog() is the one way a content script (a separate
// JS execution context that cannot import background/logging/handler.ts
// directly) gets an event into the SAME persisted log background code
// writes to via log(). `detail` arrives pre-serialized to a string (the
// content script uses shared/logSerialize.ts's serializeLogDetail itself,
// the same logic background/logging/handler.ts's own log() uses).
export const RecordLogEntryMessageSchema = z.object({
  type: z.literal('RECORD_LOG_ENTRY'),
  payload: z.object({
    level: LogLevelSchema,
    message: z.string(),
    detail: z.string().optional(),
  }),
});
export type RecordLogEntryMessage = z.infer<typeof RecordLogEntryMessageSchema>;

// --- Popup -> Background: Credentials ---
export const GetCredentialMessageSchema = z.object({
  type: z.literal('GET_CREDENTIAL'),
  payload: z.object({ origin: z.string() }),
});
export type GetCredentialMessage = z.infer<typeof GetCredentialMessageSchema>;

export const SaveCredentialMessageSchema = z.object({
  type: z.literal('SAVE_CREDENTIAL'),
  payload: z.object({ origin: z.string(), credential: CredentialRecordSchema }),
});
export type SaveCredentialMessage = z.infer<typeof SaveCredentialMessageSchema>;

export const DeleteCredentialMessageSchema = z.object({
  type: z.literal('DELETE_CREDENTIAL'),
  payload: z.object({
    origin: z.string(),
    kind: z.enum(['password', 'passkey']),
    username: z.string().nullable(),
  }),
});
export type DeleteCredentialMessage = z.infer<typeof DeleteCredentialMessageSchema>;

// --- Dashboard -> Background: list and delete stored records ---
// Accepted from the extension's own pages only (background/extensionPageGuard.ts).
export const GetSavedLoginsMessageSchema = z.object({ type: z.literal('GET_SAVED_LOGINS') });
export type GetSavedLoginsMessage = z.infer<typeof GetSavedLoginsMessageSchema>;

/** Never carries the password. */
export interface SavedLogin {
  origin: string;
  kind: CredentialRecord['kind'];
  username: string | null;
}
export type GetSavedLoginsResponse = SavedLogin[];

export const DeleteSiteRecordsMessageSchema = z.object({
  type: z.literal('DELETE_SITE_RECORDS'),
  payload: z.object({ origin: z.string() }),
});
export type DeleteSiteRecordsMessage = z.infer<typeof DeleteSiteRecordsMessageSchema>;

export const DeleteAllRecordsMessageSchema = z.object({ type: z.literal('DELETE_ALL_RECORDS') });
export type DeleteAllRecordsMessage = z.infer<typeof DeleteAllRecordsMessageSchema>;
export type DeleteRecordsResponse = undefined;

// --- Popup -> Background: pending (unconfirmed) captured credential
// (Phase 5 M4) ---
// A captured login is staged here -- session state, never the encrypted
// vault -- until the user explicitly confirms via the popup. Mirrors
// Phase 3's own pending-request pattern (design decision 6,
// docs/plans/phase-5-vault-completion.md): CONFIRM writes through the
// already-existing SAVE_CREDENTIAL path; an unconfirmed capture that's
// never opened just ages out with the rest of chrome.storage.session.
export const GetPendingCredentialMessageSchema = z.object({
  type: z.literal('GET_PENDING_CREDENTIAL'),
  payload: z.object({ origin: z.string() }),
});
export type GetPendingCredentialMessage = z.infer<typeof GetPendingCredentialMessageSchema>;

// tabId travels in the payload for the same reason SUBMIT_FIELD_DECISIONS's
// does -- the handler re-verifies the tab is still showing `origin` before
// writing anything to the vault.
export const ConfirmPendingCredentialMessageSchema = z.object({
  type: z.literal('CONFIRM_PENDING_CREDENTIAL'),
  payload: z.object({ origin: z.string(), tabId: z.number() }),
});
export type ConfirmPendingCredentialMessage = z.infer<typeof ConfirmPendingCredentialMessageSchema>;

// tabId travels here too, purely so the badge can be refreshed for the
// right tab after discarding -- discarding never writes to the vault, so
// there's no origin-mismatch risk to guard against the way CONFIRM's own
// re-verification does.
// --- Popup -> Background: fill a saved credential (Phase 5 M5) ---
// Reuses AUTOFILL_FIELDS to actually write the values (background ->
// content), the exact same relay + native-setter mechanism Phase 3
// already proved for PersonalData fields -- no new content-script message
// type needed. tabId travels here for the same stale-tab re-verification
// reason SUBMIT_FIELD_DECISIONS/CONFIRM_PENDING_CREDENTIAL's own payloads
// do.
export const FillCredentialMessageSchema = z.object({
  type: z.literal('FILL_CREDENTIAL'),
  payload: z.object({ origin: z.string(), tabId: z.number(), credential: CredentialRecordSchema }),
});
export type FillCredentialMessage = z.infer<typeof FillCredentialMessageSchema>;

// The labels of the fields that Fill would write for one account of this site, before the click.
export const PreviewCredentialFillMessageSchema = z.object({
  type: z.literal('PREVIEW_CREDENTIAL_FILL'),
  payload: z.object({ origin: z.string(), username: z.string().nullable() }),
});
export type PreviewCredentialFillMessage = z.infer<typeof PreviewCredentialFillMessageSchema>;
export type PreviewCredentialFillResponse = string[];

export const DiscardPendingCredentialMessageSchema = z.object({
  type: z.literal('DISCARD_PENDING_CREDENTIAL'),
  // capturedAt names the capture the popup was showing.
  payload: z.object({ origin: z.string(), tabId: z.number(), capturedAt: z.number() }),
});
export type DiscardPendingCredentialMessage = z.infer<typeof DiscardPendingCredentialMessageSchema>;

// The save notice on the page (top right). The content script is told the site
// and what would happen, never a value.
export const GetSaveNoticeMessageSchema = z.object({
  type: z.literal('GET_SAVE_NOTICE'),
  // The notice already on screen: asking about it again has no time limit.
  payload: z.object({ id: z.number() }).optional(),
});
export type GetSaveNoticeMessage = z.infer<typeof GetSaveNoticeMessageSchema>;
export interface SaveNotice {
  id: number;
  host: string;
  action: 'save' | 'update' | 'locked';
  // Discarding also turns off the e-mail alias made for this sign-up.
  alias: boolean;
  // A Discard that could not finish: the notice no longer saves by itself.
  held?: boolean;
}
export type GetSaveNoticeResponse = SaveNotice | null;

export const ResolveSaveNoticeMessageSchema = z.object({
  type: z.literal('RESOLVE_SAVE_NOTICE'),
  payload: z.object({
    id: z.number(),
    decision: z.enum(['save', 'discard']),
    // The countdown saved, not a press on Save.
    auto: z.boolean().optional(),
  }),
});
export type ResolveSaveNoticeMessage = z.infer<typeof ResolveSaveNoticeMessageSchema>;
export interface ResolveSaveNoticeResponse {
  // False when the notice was already resolved elsewhere.
  done: boolean;
  aliasKept?: boolean;
  // The vault locked after the submit: nothing was discarded, ask again once unlocked.
  locked?: boolean;
  // A Discard is waiting, so the countdown saved nothing.
  held?: boolean;
}

// --- Popup -> Background: secure export / local backup ---
// Argon2ParamsSchema itself lives in vault-schema.ts (M2) -- also read/
// written unencrypted via background/vault/storage.ts's
// getPassphraseArgon2Params/setPassphraseArgon2Params (M3), not just this
// backup bundle.

export const VaultBackupBundleSchema = z.object({
  formatVersion: z.literal(2),
  kdf: z.literal('argon2id'),
  kdfParams: Argon2ParamsSchema,
  argon2SaltB64: z.string(),
  ivB64: z.string(),
  ciphertextB64: z.string(),
});
export type VaultBackupBundle = z.infer<typeof VaultBackupBundleSchema>;

export const ExportVaultBackupMessageSchema = z.object({
  type: z.literal('EXPORT_VAULT_BACKUP'),
  payload: z.object({ backupPassphrase: NewPassphraseSchema }),
});
export type ExportVaultBackupMessage = z.infer<typeof ExportVaultBackupMessageSchema>;

export const RestoreVaultBackupMessageSchema = z.object({
  type: z.literal('RESTORE_VAULT_BACKUP'),
  payload: z.object({
    bundle: VaultBackupBundleSchema,
    backupPassphrase: z.string(),
    newPassphrase: NewPassphraseSchema,
  }),
});
export type RestoreVaultBackupMessage = z.infer<typeof RestoreVaultBackupMessageSchema>;

// --- Dashboard -> Background: import and merge (ADR-024) ---
// Accepted from the extension's own pages only (background/extensionPageGuard.ts).
const BackupFileSchema = z.object({
  bundle: VaultBackupBundleSchema,
  backupPassphrase: z.string(),
});

export const PreviewBackupImportMessageSchema = z.object({
  type: z.literal('PREVIEW_BACKUP_IMPORT'),
  payload: BackupFileSchema,
});
export type PreviewBackupImportMessage = z.infer<typeof PreviewBackupImportMessageSchema>;

export const ImportBackupMessageSchema = z.object({
  type: z.literal('IMPORT_BACKUP'),
  payload: BackupFileSchema,
});
export type ImportBackupMessage = z.infer<typeof ImportBackupMessageSchema>;

// A browser's password export (Chrome, Edge, Brave, Firefox), from the same pages.
const BrowserCsvFileSchema = z.object({ csv: z.string().max(MAX_CSV_BYTES) });

export const PreviewBrowserImportMessageSchema = z.object({
  type: z.literal('PREVIEW_BROWSER_IMPORT'),
  payload: BrowserCsvFileSchema,
});
export type PreviewBrowserImportMessage = z.infer<typeof PreviewBrowserImportMessageSchema>;

export const ImportBrowserCsvMessageSchema = z.object({
  type: z.literal('IMPORT_BROWSER_CSV'),
  payload: BrowserCsvFileSchema,
});
export type ImportBrowserCsvMessage = z.infer<typeof ImportBrowserCsvMessageSchema>;

export interface BrowserImportLogin {
  origin: string;
  username: string | null;
}

/** What importing a browser's file adds, and what differs from the vault. Never a password. */
export interface BrowserImportSummary {
  source: 'chromium' | 'firefox';
  added: BrowserImportLogin[];
  different: BrowserImportLogin[];
  unchanged: number;
  skipped: SkippedRow[];
}

export const GetDivergencesMessageSchema = z.object({ type: z.literal('GET_DIVERGENCES') });
export type GetDivergencesMessage = z.infer<typeof GetDivergencesMessageSchema>;

export const RevealDivergenceMessageSchema = z.object({
  type: z.literal('REVEAL_DIVERGENCE'),
  payload: z.object({ id: z.string() }),
});
export type RevealDivergenceMessage = z.infer<typeof RevealDivergenceMessageSchema>;

export const ResolveDivergencesMessageSchema = z.object({
  type: z.literal('RESOLVE_DIVERGENCES'),
  payload: z.object({ ids: z.array(z.string()).min(1), use: z.enum(['local', 'other']) }),
});
export type ResolveDivergencesMessage = z.infer<typeof ResolveDivergencesMessageSchema>;

export const GetUndoActionMessageSchema = z.object({ type: z.literal('GET_UNDO_ACTION') });
export type GetUndoActionMessage = z.infer<typeof GetUndoActionMessageSchema>;

/** What "Undo last merge" would revert, and when it was done. */
export interface UndoAction {
  label: string;
  at: number;
}

export const UndoMergeMessageSchema = z.object({ type: z.literal('UNDO_MERGE') });
export type UndoMergeMessage = z.infer<typeof UndoMergeMessageSchema>;

export interface MergeChange {
  kind: 'add' | 'update' | 'remove' | 'conflict';
  label: string;
}

export interface Divergence {
  id: string;
  label: string;
  local: string;
  other: string;
  hasPassword: boolean;
}

export interface DivergenceSecrets {
  local: string;
  other: string;
}

export const ExtensionMessageSchema = z.discriminatedUnion('type', [
  PreviewBackupImportMessageSchema,
  ImportBackupMessageSchema,
  PreviewBrowserImportMessageSchema,
  ImportBrowserCsvMessageSchema,
  GetDivergencesMessageSchema,
  RevealDivergenceMessageSchema,
  ResolveDivergencesMessageSchema,
  GetUndoActionMessageSchema,
  UndoMergeMessageSchema,
  AliasStatusMessageSchema,
  AliasConnectMessageSchema,
  AliasDisconnectMessageSchema,
  GetAliasesMessageSchema,
  DisableAliasMessageSchema,
  FormDetectedMessageSchema,
  FormSubmittedMessageSchema,
  FieldsSubmittedMessageSchema,
  GetSubmissionHistoryMessageSchema,
  GetInPageFieldsMessageSchema,
  InPageFillMessageSchema,
  InPageFillAllMessageSchema,
  GetSessionStateMessageSchema,
  GetOriginStateMessageSchema,
  GetPendingRequestMessageSchema,
  SubmitFieldDecisionsMessageSchema,
  AutofillFieldsMessageSchema,
  GetPoliciesMessageSchema,
  SetPolicyMessageSchema,
  DeletePolicyMessageSchema,
  SetDefaultBehaviourMessageSchema,
  SetHighTrustOriginMessageSchema,
  GetPrivacyLedgerMessageSchema,
  GetAllExposureMessageSchema,
  VaultStatusMessageSchema,
  CreateRootIdentityMessageSchema,
  VaultUnlockMessageSchema,
  VerifyPassphraseMessageSchema,
  AddPasskeyMessageSchema,
  RemovePasskeyMessageSchema,
  VaultLockMessageSchema,
  GetServiceIdentityMessageSchema,
  CreateServiceIdentityMessageSchema,
  GetPersonalDataMessageSchema,
  SetPersonalDataMessageSchema,
  SaveCustomFieldMessageSchema,
  DeleteCustomFieldMessageSchema,
  CreatePersonaMessageSchema,
  RenamePersonaMessageSchema,
  RegeneratePersonaMessageSchema,
  DeletePersonaMessageSchema,
  SetDefaultPersonaMessageSchema,
  GetAppSettingsMessageSchema,
  SetAppSettingsMessageSchema,
  GetLogsMessageSchema,
  ClearLogsMessageSchema,
  RecordLogEntryMessageSchema,
  GetCredentialMessageSchema,
  SaveCredentialMessageSchema,
  DeleteCredentialMessageSchema,
  GetSavedLoginsMessageSchema,
  DeleteSiteRecordsMessageSchema,
  DeleteAllRecordsMessageSchema,
  FillCredentialMessageSchema,
  PreviewCredentialFillMessageSchema,
  GetPendingCredentialMessageSchema,
  ConfirmPendingCredentialMessageSchema,
  DiscardPendingCredentialMessageSchema,
  GetSaveNoticeMessageSchema,
  ResolveSaveNoticeMessageSchema,
  ExportVaultBackupMessageSchema,
  RestoreVaultBackupMessageSchema,
]);
export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;

// --- Reply envelope: every handler resolves to exactly one of these ---
export type MessageResponse<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

// GET_SESSION_STATE's response payload shape (background/session/handler.ts's
// handleGetSessionState). Named once and imported by both the handler and
// stores/session.store.ts, rather than each declaring its own copy -- the
// message channel itself is untyped JSON, but within this single-package
// TypeScript program a rename here still forces both sides to be updated
// together at compile time.
export interface OriginSummary {
  origin: string;
  formCount: number;
  lastDetectedAt: number;
}

// GET_PENDING_REQUEST's response payload shape (background/firewall/
// handler.ts's handleGetPendingRequest) -- null when nothing has been
// detected for that origin this session, matching GET_ORIGIN_STATE's own
// null-when-absent convention above.
//
// availableResponses is computed server-side (background has PersonalData
// and aliasProviderConfig; the popup has neither) using the exact same
// responseAvailability.ts logic handleSubmitFieldDecisions re-validates
// against later -- one source of truth for "what's allowed," not a second
// client-side copy that could drift. Keyed by fieldType, not per-field,
// since two fields sharing a fieldType always share the same availability.
// A field the extension filled on page load, without a click.
export interface FilledField {
  formIndex: number;
  label: string;
  responseType: ResponseType;
}

export interface PendingRequest {
  forms: ClassifiedForm[];
  autoFilled: FilledField[];
  // These three are per field, keyed by getPendingKey (shared/fieldKey.ts): two
  // fields of one type can differ in being required and in the parts they hold.
  availableResponses: Record<string, ResponseType[]>;
  // The same for custom fields: a custom value is never synthetic or an alias.
  availableCustomResponses: Record<string, ResponseType[]>;
  // Phase 4 -- the Policy Engine's resolved action per fieldType, computed
  // server-side the same way background/policy/autoApply.ts's own
  // automatic path resolves each field, so the popup can pre-fill a
  // decision without re-implementing resolvePolicy's logic itself. A
  // field resolving to 'ask' here is intentionally left out of
  // decisions -- that's the whole point of "only asks what falls outside
  // the rules."
  resolvedActions: Record<string, PolicyAction>;
  // What to preselect for a field left at 'ask' with no rule, from the default
  // behaviour. Absent for safe-mode sites and ruled
  // fields. Only a preselection: the user still clicks Submit.
  defaultActions: Record<string, PolicyAction>;
  // Phase 4 M6 -- government/financial safe mode. True when the user has
  // marked this exact origin high-trust; the popup uses this to show the
  // "safe mode" warning banner, and it's also the reason every field
  // above resolved to 'ask' regardless of any stored policy rule (see
  // resolvePolicy's own safe-mode-first ordering).
  isHighTrustOrigin: boolean;
  // Whether choosing 'alias' works as is: connected, or this site already has one.
  aliasReady: boolean;
  // The identities to pick from, and per field (getPendingKey) the one ID starts on.
  personas: PersonaRef[];
  personaIds: Record<string, string>;
}
// Never null (a /code-review finding fixed this): isHighTrustOrigin is a
// persistent per-origin setting the popup needs even when no form has
// been detected this session, so handleGetPendingRequest always returns a
// full PendingRequest with forms: [] rather than short-circuiting.
export type GetPendingRequestResponse = PendingRequest;

// SUBMIT_FIELD_DECISIONS's response payload shape (background/firewall/
// handler.ts's handleSubmitFieldDecisions) -- resolvedValues mirrors
// AUTOFILL_FIELDS's own `values` shape so the popup can show what was
// actually filled without a second round trip, even though the real
// write-back happens in the content script via the relayed AUTOFILL_FIELDS
// message, not via this response directly.
export interface SubmitFieldDecisionsResponse {
  resolvedValues: Record<string, string>;
  // Why the alias fields were left empty; the other fields were still filled.
  aliasError?: string;
  // A field no longer matches what the popup showed: nothing was filled.
  changed?: boolean;
}

// SET_POLICY/DELETE_POLICY's response payload shape (background/policy/
// handler.ts) -- both return the full, current policies array rather than
// just the one rule touched, so the caller never needs a second round
// trip to refresh its own list after a write.
export type SetPolicyResponse = PolicyRule[];
export type DeletePolicyResponse = PolicyRule[];

// GET_POLICIES's response shape -- Phase 7 Part A M5 adds
// availableResponses alongside the plain policies array PendingRequest's
// own shape (above) already established this exact convention for: which
// ResponseType choices are actually offerable per field is computed
// server-side (background has PersonalData and aliasProviderConfig; the
// Dashboard has neither) using the same responseAvailability.ts logic
// SUBMIT_FIELD_DECISIONS re-validates against -- one source of truth for
// "what's allowed," not a second client-side copy that could drift.
// Unlike PendingRequest's version (keyed only by fieldTypes actually
// present in a form), this covers every PersonalDataFieldName key
// unconditionally, since the Personal Data tab's per-field default-policy
// dropdowns aren't scoped to any one page's forms.
export type SetDefaultBehaviourResponse = DefaultBehaviour;

export interface GetPoliciesResponse {
  policies: PolicyRule[];
  defaultBehaviour: DefaultBehaviour;
  availableResponses: Record<PersonalDataFieldName, ResponseType[]>;
}

// SET_HIGH_TRUST_ORIGIN's response payload shape -- the full, current
// list, same "avoid a second round trip" convention as the policy
// responses above.
export type SetHighTrustOriginResponse = string[];

// GET_PRIVACY_LEDGER's response payload shape (background/policy/handler.ts).
export type GetPrivacyLedgerResponse = PrivacyLedgerEntry[];

// GET_ALL_EXPOSURE's response payload shape -- every ledger entry and
// submission across every origin, unfiltered; the receiving end groups them.
export interface GetAllExposureResponse {
  entries: PrivacyLedgerEntry[];
  submissions: SubmissionEntry[];
}

// VAULT_STATUS's response payload shape (background/vault/handler.ts's
// handleVaultStatus). outdated: the stored vault is from an earlier format and cannot
// be opened.
export interface VaultStatusResponse {
  initialized: boolean;
  locked: boolean;
  outdated: boolean;
  passkeyCredentialIds: string[];
}

// GET_SERVICE_IDENTITY/CREATE_SERVICE_IDENTITY's response payload shapes
// (background/identity/handler.ts) reuse ServiceIdentityMeta directly
// rather than inventing a trimmed response type the way OriginSummary/
// VaultStatusResponse were invented. Repointed from the old
// ServiceIdentityRecord (which nested real credential/alias VALUES) to
// ServiceIdentityMeta (index-tier metadata only) by the vault storage
// tiering refactor's Step 5, per ADR-015 -- M7's original acceptance
// criterion ("the exact same keypair" survives a backup restore) still
// holds, just verified via identifierB64 specifically now rather than "the
// exact same record," since a record's nested credentials/aliases no
// longer exist on this type at all.
export type GetServiceIdentityResponse = ServiceIdentityMeta | null;
export type CreateServiceIdentityResponse = ServiceIdentityMeta;

// GET_PERSONAL_DATA/SET_PERSONAL_DATA and GET_CREDENTIAL/SAVE_CREDENTIAL/
// DELETE_CREDENTIAL's response payload shapes (background/vault/
// personalData/handler.ts, background/vault/credentials/handler.ts), same
// direct-alias convention as GetServiceIdentityResponse above (M6).
// GetCredentialResponse is an array, not a single record -- GET_CREDENTIAL's
// payload carries no `kind`, so it can only mean "every credential stored
// for this origin" (0-2 entries, per the at-most-one-per-kind constraint on
// ServiceIdentityRecordSchema.credentials).
export type GetPersonalDataResponse = PersonalData;
export type SetPersonalDataResponse = PersonalData;
export type SaveCustomFieldResponse = PersonalData;
export type DeleteCustomFieldResponse = PersonalData;
export type PersonaResponse = PersonalData;

// GET_APP_SETTINGS/SET_APP_SETTINGS's response payload shapes
// (background/settings/handler.ts).
export type GetAppSettingsResponse = AppSettings;
export type SetAppSettingsResponse = AppSettings;
export type GetLogsResponse = LogEntry[];
export type ClearLogsResponse = undefined;
export type RecordLogEntryResponse = undefined;
export type GetCredentialResponse = CredentialRecord[];
export type SaveCredentialResponse = CredentialRecord;
export type DeleteCredentialResponse = undefined;

// GET_PENDING_CREDENTIAL/CONFIRM_PENDING_CREDENTIAL/
// DISCARD_PENDING_CREDENTIAL's response payload shapes
// (background/vault/credentials/handler.ts, M4). null when nothing is
// staged for that origin, matching GET_ORIGIN_STATE's own
// null-when-absent convention. CONFIRM's response is the just-saved
// CredentialRecord (SAVE_CREDENTIAL's own response shape) -- the popup
// never needs a second round trip to see what was actually persisted.
export interface PendingCredential {
  identifier: string | null;
  password: string;
  capturedAt: number;
  // What a discard has to take back.
  tabId?: number;
  submittedAt?: number;
  alias?: boolean;
  // Sent with the vault already locked, so the vault holds nothing of it.
  sentLocked?: boolean;
  discardAsked?: boolean;
  // Chosen on a sign-up or change form: it may have no other copy.
  newPassword?: boolean;
}
export type GetPendingCredentialResponse = PendingCredential | null;

// FILL_CREDENTIAL's response payload shape -- false when the current page
// has no password-bearing form to fill into at all (a stale/closed tab,
// or a page that navigated away from any form since it was last
// detected), true once AUTOFILL_FIELDS was actually relayed.
export interface FillCredentialResponse {
  filled: boolean;
}
export type ConfirmPendingCredentialResponse = CredentialRecord;
export interface DiscardPendingCredentialResponse {
  aliasKept?: boolean;
  locked?: boolean;
  // A newer capture replaced the one named: nothing was discarded.
  stale?: boolean;
}

// EXPORT_VAULT_BACKUP/RESTORE_VAULT_BACKUP's response payload shapes
// (background/vault/handler.ts), same direct-alias convention as above (M7).
export type ExportVaultBackupResponse = VaultBackupBundle;
export type RestoreVaultBackupResponse = Record<string, never>;
