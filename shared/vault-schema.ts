// Zod schemas for the vault's full data tree (docs/data-model.md). Schema,
// storage, and encryption for these trees is Phase 2's job; the *behavior*
// that reads/writes Policies and PrivacyLedger meaningfully is Phase 4's,
// and Aliases provider integration is Phase 6's -- see
// docs/plans/phase-2-local-identity-vault.md's scope boundary table.
//
// Storage is split across three independently-encrypted tiers
// (docs/adr/ADR-015-three-tier-vault-storage.md): VaultIndexSchema
// (RootIdentity + per-origin metadata only, decrypted on every unlock),
// PersonalDataSchema (its own storage key), and SitePayloadSchema (one per
// origin, holding that site's real Credentials/Aliases VALUES -- decrypted
// only when that specific origin is actually accessed). data-model.md's own
// ASCII tree predates this split and reads as one nested document; it's
// conceptual, not a literal storage layout.

import { z } from 'zod';
import { base64ToBytes } from './bytes';

/** Base64 of exactly 32 bytes: the size of every root secret and salt. */
export const Bytes32B64Schema = z.string().refine((value) => {
  try {
    return base64ToBytes(value).length === 32;
  } catch {
    return false;
  }
}, 'must be base64 of exactly 32 bytes');

// --- Sensitivity classification (data-model.md) ---
export const SensitivityLevelSchema = z.enum(['public', 'private', 'sensitive']);
export type SensitivityLevel = z.infer<typeof SensitivityLevelSchema>;

// --- Response types per field (data-model.md) ---
// 'persona': the values of one of the user's identities (ADR-035).
export const ResponseTypeSchema = z.enum(['real', 'alias', 'synthetic', 'persona', 'deny']);
export type ResponseType = z.infer<typeof ResponseTypeSchema>;

// --- Argon2id parameters (ADR-012) ---
// Lives here, not shared/messages.ts, so RootIdentitySchema below can
// reference it without messages.ts's schemas creating a circular import
// (messages.ts already imports several schemas FROM this file).
//
// Upper bounds matter here, not just lower ones: this schema validates
// VaultBackupBundle.kdfParams (shared/messages.ts) at RESTORE_VAULT_BACKUP's
// untrusted-input boundary. Without a ceiling, a corrupted or malicious
// backup file's kdfParams could force an effectively unbounded Argon2id
// computation (@noble/hashes's own maxmem default caps runaway `m`, but
// nothing caps `t` or `p`) instead of failing validation fast. Bounds below
// are generous relative to DEFAULT_ARGON2_PARAMS (t=2, m=19456, p=1) while
// still ruling out a pathological value.
export const Argon2ParamsSchema = z.object({
  t: z.number().int().positive().max(10), // iterations
  m: z.number().int().positive().max(1_048_576), // memory, KiB (<= 1 GiB)
  p: z.number().int().positive().max(16), // parallelism
});
export type Argon2Params = z.infer<typeof Argon2ParamsSchema>;

// --- RootIdentity ---
// rootSecretB64 is the HKDF ikm for every Service Identity derivation
// (ADR-010) -- generated once at setup (M4), encrypted at rest as part of
// the Tier 1 index (ADR-015). FixedAppSalt, VaultUnlockKey, and
// passphraseArgon2Params are deliberately NOT part of this schema --
// FixedAppSalt lives unencrypted in browser.storage.local (HKDF salts
// aren't secret), VaultUnlockKey is never persisted anywhere, session-cached
// only (see docs/plans/phase-2-local-identity-vault.md's three-key
// hierarchy), and passphraseArgon2Params (ADR-012) also lives unencrypted in
// browser.storage.local -- background/vault/storage.ts's
// getPassphraseArgon2Params/setPassphraseArgon2Params -- specifically
// because the passphrase-unlock derivation needs to read it BEFORE it can
// derive the key that decrypts this very blob; putting it inside the
// encrypted tree (M2's original placement) was a chicken-and-egg bug caught
// during M3.
export const RootIdentitySchema = z.object({
  rootSecretB64: z.string(),
  createdAt: z.number(), // epoch ms
});
export type RootIdentity = z.infer<typeof RootIdentitySchema>;

// --- PersonalData (data-model.md's exact field list) ---
// All fields optional: a freshly-created vault has none filled in yet --
// this is "the key itself might not be sent" (established .optional()
// convention from shared/messages.ts), not "the key exists but is empty."
export const MAX_CUSTOM_FIELDS = 100;

// A field the user names themselves (ADR-026). `id` is random and never changes,
// so a rename or a new value is the same item to a merge.
export const CustomFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1).max(100),
  value: z.string().min(1).max(1000),
});
export type CustomField = z.infer<typeof CustomFieldSchema>;

const ProfileSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  birthDate: z.string().optional(), // ISO 8601 date
  nationalId: z.string().optional(), // CPF or local equivalent
  gender: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  street: z.string().optional(),
  number: z.string().optional(),
  complement: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  country: z.string().optional(),
  company: z.string().optional(),
  jobTitle: z.string().optional(),
});

// --- Identities (personas) ---
// A set of made-up values for one country, fixed once generated, offered as an
// answer of its own next to Real and Generated. Named "persona" in code so it is not
// taken for the root or a site identity; the interface says "Identity".
export const MAX_PERSONAS = 100;

export const PersonaCountrySchema = z.enum(['DE', 'US', 'GB', 'FR', 'BR']);
export type PersonaCountry = z.infer<typeof PersonaCountrySchema>;

export const PERSONA_COUNTRY_LABELS: Record<PersonaCountry, string> = {
  DE: 'Germany',
  US: 'United States',
  GB: 'United Kingdom',
  FR: 'France',
  BR: 'Brazil',
};

export const PersonaValuesSchema = ProfileSchema.pick({
  firstName: true,
  lastName: true,
  birthDate: true,
  email: true,
  phone: true,
  street: true,
  number: true,
  city: true,
  state: true,
  postalCode: true,
  country: true,
  company: true,
})
  .required()
  .extend({
    // Only where the country has them.
    nationalId: ProfileSchema.shape.nationalId,
    neighbourhood: z.string().optional(),
  });
export type PersonaValues = z.infer<typeof PersonaValuesSchema>;

// `id` is random and never changes, so a rename or a regeneration is the same item
// to a merge.
export const PersonaSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  country: PersonaCountrySchema,
  values: PersonaValuesSchema,
  createdAt: z.number(),
});
export type Persona = z.infer<typeof PersonaSchema>;

// An identity as a field decision names it: never its values.
export const PersonaRefSchema = PersonaSchema.pick({ id: true, name: true });
export type PersonaRef = z.infer<typeof PersonaRefSchema>;

export const PersonalDataSchema = ProfileSchema.extend({
  // No max here: joining two vaults keeps every field of both (ADR-026).
  customFields: z.array(CustomFieldSchema).optional(),
  // No max either, for the same reason.
  personas: z.array(PersonaSchema).optional(),
  // The identity offered first. Absent: always ask which one. Each device keeps its
  // own on an import, as with the default behaviour.
  defaultPersonaId: z.string().min(1).optional(),
});
export type PersonalData = z.infer<typeof PersonalDataSchema>;

// What SET_PERSONAL_DATA may write: the profile fields, never the custom ones or
// the identities.
export const PersonalDataPatchSchema = ProfileSchema;
export type PersonalDataPatch = z.infer<typeof PersonalDataPatchSchema>;

// The literal set of the profile fields' own keys -- kept in exact sync
// by hand (zod has no built-in "enum of this object schema's keys"
// helper); PERSONAL_DATA_FIELD_SENSITIVITY/_DEFAULT_ACTION below are both
// Record<keyof PersonalData, ...>, so a drift here surfaces as a
// TypeScript error there, not silently. Lives here, not shared/messages.ts
// (where it originated in Phase 3), so Phase 4's PolicyRuleSchema can
// reference it without shared/messages.ts <-> shared/vault-schema.ts
// becoming a circular import -- moved up to this, its natural home
// alongside the schema it enumerates, once a second file needed it.
export const PersonalDataFieldNameSchema = z.enum([
  'firstName',
  'lastName',
  'birthDate',
  'nationalId',
  'gender',
  'email',
  'phone',
  'website',
  'street',
  'number',
  'complement',
  'city',
  'state',
  'postalCode',
  'country',
  'company',
  'jobTitle',
]);
export type PersonalDataFieldName = z.infer<typeof PersonalDataFieldNameSchema>;

// How the Dashboard groups the profile.
export const PERSONAL_DATA_GROUPS: { title: string; fields: PersonalDataFieldName[] }[] = [
  { title: 'Personal', fields: ['firstName', 'lastName', 'birthDate', 'nationalId', 'gender'] },
  { title: 'Contact', fields: ['email', 'phone', 'website'] },
  {
    title: 'Address',
    fields: ['street', 'number', 'complement', 'city', 'state', 'postalCode', 'country'],
  },
  { title: 'Work', fields: ['company', 'jobTitle'] },
];

export const PERSONAL_DATA_FIELD_LABELS: Record<PersonalDataFieldName, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  birthDate: 'Birth date',
  nationalId: 'National ID',
  gender: 'Gender',
  email: 'E-mail',
  phone: 'Phone',
  website: 'Website',
  street: 'Street',
  number: 'Number',
  complement: 'Complement',
  city: 'City',
  state: 'State',
  postalCode: 'Postal code',
  country: 'Country',
  company: 'Company',
  jobTitle: 'Job title',
};

// A static field->sensitivity map mirroring data-model.md's own table --
// data, not Policy Engine behavior (that stays Phase 4's), so it belongs
// here alongside the schema it classifies.
export const PERSONAL_DATA_FIELD_SENSITIVITY: Record<PersonalDataFieldName, SensitivityLevel> = {
  firstName: 'sensitive',
  lastName: 'sensitive',
  birthDate: 'sensitive',
  nationalId: 'sensitive',
  gender: 'sensitive',
  email: 'private',
  phone: 'sensitive',
  website: 'private',
  street: 'sensitive',
  number: 'sensitive',
  complement: 'sensitive',
  city: 'private',
  state: 'public',
  postalCode: 'sensitive',
  country: 'public',
  company: 'private',
  jobTitle: 'private',
};

// The real value of these is never filled without the user choosing it, whatever
// a rule, the default behaviour or "Fill real data automatically" says (ADR-032).
export const NEVER_AUTO_REAL_FIELDS: ReadonlySet<PersonalDataFieldName> = new Set(['nationalId']);

// --- Policy actions (Phase 4) ---
// A policy needs to express more than the five ResponseTypes: Sensitive
// fields are meant to keep prompting even under a
// "policy" (browser-architecture.md's own pipeline: "the user is only
// prompted for fields the Policy Engine didn't already have a rule for,
// OR that are flagged sensitive") -- their own default
// policy action IS "ask", not a sixth kind of disclosed value. 'ask' is
// therefore a PolicyAction, never a ResponseType.
export const PolicyActionSchema = z.union([ResponseTypeSchema, z.literal('ask')]);
export type PolicyAction = z.infer<typeof PolicyActionSchema>;

// What the popup preselects for a field that has no rule (ADR-027). Never fills by itself.
export const DefaultBehaviourSchema = z.enum(['aliasAndFake', 'persona', 'real', 'ask', 'deny']);
export type DefaultBehaviour = z.infer<typeof DefaultBehaviourSchema>;

export const DEFAULT_BEHAVIOUR_LABELS: Record<DefaultBehaviour, string> = {
  aliasAndFake: 'Alias and generated',
  persona: 'ID',
  real: 'Real',
  ask: 'Ask',
  deny: 'Nothing',
};

// Baseline used when no PolicyRule (Phase 4) matches a field -- lifted
// from privacy-model.md's own example rules ("email -> alias by default",
// "CPF -> always ask", "name -> ask", "address -> always ask"). It only
// applies to a field that looks required, which never starts on Deny, so
// the phone asks too; an optional one is denied before this is read.
// email's 'ask' here is the no-alias-provider-configured case;
// background/policy/resolve.ts substitutes 'alias' once one is configured,
// mirroring responseAvailability.ts's own alias-gating logic exactly.
export const PERSONAL_DATA_FIELD_DEFAULT_ACTION: Record<PersonalDataFieldName, PolicyAction> = {
  firstName: 'ask',
  lastName: 'ask',
  birthDate: 'ask',
  nationalId: 'ask',
  gender: 'ask',
  email: 'ask',
  phone: 'ask',
  website: 'ask',
  street: 'ask',
  number: 'ask',
  complement: 'ask',
  city: 'ask',
  state: 'ask',
  postalCode: 'ask',
  country: 'ask',
  company: 'ask',
  jobTitle: 'ask',
};

// --- Credentials ---
// Password: a real secret, protected only by whole-blob AES-GCM -- no
// field-level encryption, matching Attestto's own validated choice
// (research/attestto-teardown.md §1).
export const PasswordCredentialSchema = z.object({
  kind: z.literal('password'),
  username: z.string().nullable(),
  password: z.string(),
});
export type PasswordCredential = z.infer<typeof PasswordCredentialSchema>;

// Passkey: a REFERENCE only, per ADR-011's metadata-only WebAuthn mode --
// never private key material. The private key lives in the OS/hardware
// authenticator, never in this vault.
export const PasskeyCredentialSchema = z.object({
  kind: z.literal('passkey'),
  rpId: z.string(),
  credentialId: z.string(), // base64url, per WebAuthn convention
});
export type PasskeyCredential = z.infer<typeof PasskeyCredentialSchema>;

export const CredentialRecordSchema = z.discriminatedUnion('kind', [
  PasswordCredentialSchema,
  PasskeyCredentialSchema,
]);
export type CredentialRecord = z.infer<typeof CredentialRecordSchema>;

// A site holds one passkey and one password per username (ADR-024). No username
// and an empty one are the same account.
export const usernameOf = (credential: CredentialRecord) =>
  credential.kind === 'password' ? credential.username : null;

export const isAccount = (
  credential: CredentialRecord,
  kind: CredentialRecord['kind'],
  username: string | null,
) => credential.kind === kind && (usernameOf(credential) ?? '') === (username ?? '');

// Bare credential kind, without the rest of a full CredentialRecord --
// needed by ServiceIdentityMetaSchema below (ADR-015's index tier) to
// record WHICH kinds exist for an origin without ever storing their values.
export const CredentialKindSchema = z.enum(['password', 'passkey']);
export type CredentialKind = z.infer<typeof CredentialKindSchema>;

// --- Aliases ---
export const AliasProviderNameSchema = z.enum(['none', 'simplelogin', 'addy']);
export type AliasProviderName = z.infer<typeof AliasProviderNameSchema>;

// provider/providerAliasId/value/note are named explicitly in
// data-model.md's prose; `field` and `createdAt` come from
// research/email-alias-integration.md's own pseudocode sketch (needed to
// round-trip what real alias-provider APIs actually return) -- not
// literally enumerated in data-model.md's prose, added here deliberately.
export const AliasRecordSchema = z
  .object({
    provider: AliasProviderNameSchema,
    providerAliasId: z.string().nullable(), // null when provider is 'none'
    field: z.string(), // which field this alias substitutes, e.g. 'email'
    value: z.string(),
    note: z.string().nullable(), // SimpleLogin's `hostname` / addy.io's `description`
    createdAt: z.number(),
    // false once disabled from the Dashboard: it no longer receives mail.
    active: z.boolean().default(true),
    // Set while a disable is not confirmed by the provider: the alias is not filled.
    pendingDisable: z.boolean().optional(),
  })
  // Enforces the invariant the field comment above already documents:
  // providerAliasId is null exactly when there's no real provider behind
  // this alias, never independently of it.
  .refine((record) => (record.provider === 'none') === (record.providerAliasId === null), {
    message: "providerAliasId must be null if and only if provider is 'none'",
  });
export type AliasRecord = z.infer<typeof AliasRecordSchema>;

// 'none' until the user connects their own alias provider account (ADR-023).
export const AliasProviderConfigSchema = z.object({
  provider: AliasProviderNameSchema.default('none'),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(), // supports a self-hosted instance
  domain: z.string().optional(), // the username subdomain new aliases are created on
  plan: z.string().optional(),
});
export type AliasProviderConfig = z.infer<typeof AliasProviderConfigSchema>;

// --- ServiceIdentities ---
export const ServiceIdentityHistoryEntrySchema = z.object({
  action: z.string(), // e.g. 'created', 'credential_added', 'accessed'
  at: z.number(),
});
export type ServiceIdentityHistoryEntry = z.infer<typeof ServiceIdentityHistoryEntrySchema>;

// --- ServiceIdentityMeta (Tier 1 index entry, ADR-015) ---
// Metadata-only per-origin view: enough to answer "which sites do I have
// an account for" and "what kind of credential does this site have" without
// ever decrypting that site's actual secret values (Tier 3, SitePayloadSchema
// near VaultIndexSchema below). Supersedes the pre-tiering-refactor
// ServiceIdentityRecordSchema, which nested real credential/alias VALUES
// inline -- exactly what the vault storage tiering refactor
// (docs/plans/phase-2-vault-tiering-refactor.md, ADR-015) moves out of the
// always-decrypted index. That older schema was deleted once its last
// consumer was migrated (Step 7) -- see git history if the old shape is
// ever needed for reference.
export const ServiceIdentityMetaSchema = z.object({
  origin: z.string(), // CanonicalOrigin as a plain string, same convention as every other origin field in this file
  identifierB64: z.string(), // the derived Ed25519 public key for this origin (ADR-010)
  createdAt: z.number(),
  // Which credential KINDS exist, not their values -- the whole point of
  // the index tier is answering "does this site have a password/passkey"
  // without ever decrypting that site's actual secret values.
  credentialKinds: z
    .array(CredentialKindSchema)
    .refine((kinds) => new Set(kinds).size === kinds.length, {
      message: 'at most one credential per kind is allowed per service identity',
    }),
  aliasCount: z.number().int().nonnegative(),
  history: z.array(ServiceIdentityHistoryEntrySchema),
  // Random (a UUID), never derived from `origin` -- a deterministic name,
  // even hashed, would let an attacker with mere read access to
  // browser.storage.local (no decryption needed) enumerate candidate
  // origins against the naming scheme and recover the site list from key
  // NAMES alone, defeating the index's entire purpose (ADR-015's first
  // supporting rule).
  payloadStorageKey: z.string(),
});
export type ServiceIdentityMeta = z.infer<typeof ServiceIdentityMetaSchema>;

// --- Policies / PrivacyLedger ---
// Shaped schema-only in Phase 2; Phase 4 (docs/plans/
// phase-4-privacy-ledger-policy-engine.md) is the first to construct,
// read, or test against either type (confirmed by grep before this
// change), so both were free to reshape rather than migrate. The
// original {fieldSensitivity, defaultResponse: ResponseType} shape didn't
// match privacy-model.md's own Policy Engine table -- it gives DIFFERENT
// defaults to two fields of the SAME sensitivity tier (name -> Ask,
// phone -> Deny, both "Sensitive"), so a rule keyed by sensitivity level
// alone can't represent it. Rules are now keyed by field type and
// optionally scoped to one origin.
export const PolicyScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('global') }),
  z.object({ kind: z.literal('origin'), origin: z.string() }),
]);
export type PolicyScope = z.infer<typeof PolicyScopeSchema>;

export const PolicyRuleSchema = z.object({
  scope: PolicyScopeSchema,
  fieldType: PersonalDataFieldNameSchema,
  action: PolicyActionSchema,
  // The identity a 'persona' rule fills from. Absent: the site's, or the default one.
  personaId: z.string().min(1).optional(),
});
export type PolicyRule = z.infer<typeof PolicyRuleSchema>;

// disclosedFields records WHICH PolicyAction was actually used per field
// (privacy-model.md's own example ledger entry: "Email -> alias",
// "Name -> real") -- a bare field-name list can't answer that. 'deny'/
// 'ask'-that-resolved-to-nothing-disclosed fields belong in deniedFields
// instead, never both.
export const PrivacyLedgerEntrySchema = z.object({
  origin: z.string(),
  at: z.number(),
  requestedFields: z.array(PersonalDataFieldNameSchema),
  // z.partialRecord, not z.record -- with an enum key schema, z.record
  // infers a COMPLETE Record requiring every key present (confirmed
  // empirically: z.infer rejected a disclosedFields object missing any of
  // every field name). A single disclosure will usually only ever
  // touch a few fields.
  disclosedFields: z.partialRecord(PersonalDataFieldNameSchema, ResponseTypeSchema),
  deniedFields: z.array(PersonalDataFieldNameSchema),
  // The labels of the custom fields that were filled. Never their values.
  customFields: z.array(z.string()).optional(),
  // The identity each 'persona' field was filled from, under its name at the time.
  personas: z.partialRecord(PersonalDataFieldNameSchema, PersonaRefSchema).optional(),
  // Always null until Phase 5 wires biometric authorization -- shaped now
  // for the same reason Phase 2 shaped Policies/PrivacyLedger themselves
  // ahead of this phase: privacy-model.md's own example entry already
  // shows "Authorization: Fingerprint".
  authorizationMethod: z.string().nullable(),
});
export type PrivacyLedgerEntry = z.infer<typeof PrivacyLedgerEntrySchema>;

// --- Submitted forms (ADR-021) ---
// Labels and data types only. There is deliberately no place here for a value.
export const SubmittedLabelSchema = z.object({
  label: z.string(),
  filledByExtension: z.boolean(),
  // null: not personal data. Absent: recorded before types were, so unknown.
  dataType: PersonalDataFieldNameSchema.nullable().optional(),
});

export const SubmissionEntrySchema = z.object({
  origin: z.string(),
  at: z.number(),
  fields: z.array(SubmittedLabelSchema),
});
export type SubmissionEntry = z.infer<typeof SubmissionEntrySchema>;

// --- Merging (ADR-024) ---
// When an item was last written or deleted, and a random name for the version
// written. No value, ever, and nothing derived from one.
export const StampSchema = z.object({
  at: z.number(),
  deleted: z.boolean().optional(),
  id: z.string().optional(),
});
export type Stamp = z.infer<typeof StampSchema>;

// What a site's fake values and key derive from, when it is not this vault's own.
export const SiteRootSchema = z.object({
  rootSecretB64: Bytes32B64Schema,
  saltB64: Bytes32B64Schema,
});
export type SiteRoot = z.infer<typeof SiteRootSchema>;

// The other value of something that differs, kept until the user picks one.
export const ConflictSchema = z.object({
  at: z.number(),
  /** The names of the version, several when copies of one value met. */
  versions: z.array(z.string()).min(1),
  item: z.discriminatedUnion('type', [
    z.object({ type: z.literal('login'), origin: z.string(), value: CredentialRecordSchema }),
    z.object({ type: z.literal('alias'), origin: z.string(), value: AliasRecordSchema }),
    z.object({
      type: z.literal('personal'),
      field: PersonalDataFieldNameSchema,
      value: z.string(),
    }),
    z.object({
      type: z.literal('rule'),
      origin: z.string().nullable(),
      field: PersonalDataFieldNameSchema,
      value: PolicyActionSchema,
      personaId: z.string().optional(),
    }),
    z.object({ type: z.literal('identity'), origin: z.string(), value: SiteRootSchema }),
    z.object({ type: z.literal('aliasProvider'), value: AliasProviderConfigSchema }),
    z.object({ type: z.literal('custom'), value: CustomFieldSchema }),
    z.object({ type: z.literal('persona'), value: PersonaSchema }),
  ]),
});
export type Conflict = z.infer<typeof ConflictSchema>;

// --- Vault Index (Tier 1, ADR-015) ---
// Supersedes the pre-tiering-refactor VaultDataSchema, which held
// RootIdentity, PersonalData, and every origin's full credential/alias
// values as one single-encrypted tree. See
// docs/adr/ADR-015-three-tier-vault-storage.md; that older schema was
// deleted once its last consumer (background/vault/storage.ts's
// whole-blob read/write functions) was migrated (Step 7).
// Decrypted on every unlock -- RootIdentity plus per-origin METADATA ONLY
// (ServiceIdentityMetaSchema above), no credential/alias VALUES and no
// PersonalData (that's its own tier, Tier 2, stored under a completely
// separate key -- see the "Storage-key naming" table in
// docs/plans/phase-2-vault-tiering-refactor.md).
export const VaultIndexSchema = z.object({
  schemaVersion: z.literal(1),
  rootIdentity: RootIdentitySchema,
  serviceIdentities: z.record(z.string(), ServiceIdentityMetaSchema), // keyed by CanonicalOrigin
  aliasProviderConfig: AliasProviderConfigSchema,
  policies: z.array(PolicyRuleSchema),
  // Defaulted so a backup written before this field still opens.
  defaultBehaviour: DefaultBehaviourSchema.default('aliasAndFake'),
  privacyLedger: z.array(PrivacyLedgerEntrySchema),
  // Defaulted so a vault or backup written before this field still opens.
  submissionHistory: z.array(SubmissionEntrySchema).default([]),
  // Government/financial safe mode (Phase 4) -- a user-maintained list,
  // not automatic domain/TLS/community-list detection (privacy-model.md
  // mentions that as one option among several; it needs an external data
  // source this project doesn't have and, per ADR-001/ADR-007, shouldn't
  // depend on). A high-trust origin's policy resolution always returns
  // 'ask' for every field regardless of any stored PolicyRule -- its own
  // array rather than folded into PolicyRule, since "always ask
  // regardless of field type" doesn't fit a per-field-type rule shape.
  highTrustOrigins: z.array(z.string()),
  // ADR-024. Absent until something is written or imported.
  stamps: z.record(z.string(), StampSchema).optional(),
  /** Versions that were replaced or rejected: they lose every later merge. */
  dismissed: z.array(z.string()).optional(),
  /** Sites handed a synthetic value. Kept when their records are deleted. */
  syntheticSites: z.array(z.string()).optional(),
  siteRoots: z.record(z.string(), SiteRootSchema).optional(),
  /** Username code keys of the vaults merged into this one (ADR-024). */
  codeKeys: z.array(Bytes32B64Schema).optional(),
});
export type VaultIndex = z.infer<typeof VaultIndexSchema>;

// --- Site Payload (Tier 3, ADR-015) ---
// One per origin, stored under browser.storage.local key
// `if_vault_site_<payloadStorageKey>_v1` (never keyed by origin itself --
// see ServiceIdentityMetaSchema.payloadStorageKey's own comment above),
// encrypted with a key derived on demand (background/vault/siteKey.ts).
// Holds the real credential/alias VALUES the index above only summarizes.
export const SitePayloadSchema = z.object({
  origin: z.string(), // redundant with the index entry -- lets a standalone decrypt sanity-check it landed on the RIGHT site's blob, not a misrouted one
  credentials: z
    .array(CredentialRecordSchema)
    .refine(
      (credentials) =>
        new Set(credentials.map((c) => JSON.stringify([c.kind, usernameOf(c) ?? '']))).size ===
        credentials.length,
      { message: 'at most one passkey and one password per username is allowed per site' },
    ),
  aliases: z.array(AliasRecordSchema),
});
export type SitePayload = z.infer<typeof SitePayloadSchema>;
