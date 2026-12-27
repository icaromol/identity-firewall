import { getAutoSafeModeReason } from '../../shared/autoSafeMode';
import { getFieldKey } from '../../shared/fieldKey';
import type {
  ClassifiedField,
  ClassifiedForm,
  GetPendingRequestMessage,
  GetPendingRequestResponse,
  SubmitFieldDecisionsMessage,
  SubmitFieldDecisionsResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type {
  PersonalData,
  PersonalDataFieldName,
  PolicyAction,
  ResponseType,
} from '../../shared/vault-schema';
import { addyStatus } from '../alias/handler';
import { findSiteAlias, getOrCreateSiteAlias } from '../alias/storage';
import { type SiteSecret, siteSecret } from '../identity/siteRoot';
import { log } from '../logging/handler';
import { defaultAction } from '../policy/defaultBehaviour';
import { recordDisclosure } from '../policy/ledger';
import { type PlannedFill, relayAutofill } from '../policy/relayAutofill';
import { resolveFieldPolicy } from '../policy/resolve';
import { getSessionState } from '../session/state';
import { assertTabShowsOrigin } from '../tabOriginGuard';
import { getPersonalData } from '../vault/personalData/storage';
import { getCachedUnlockKey, readVaultIndex, VaultLockedError } from '../vault/storage';
import { partsOf, withCustomFields } from './classifier';
import { availableCustomResponses, availableResponses } from './responseAvailability';
import { customFieldValue, disclosedParts, generateResponseValue } from './responseGenerator';

export async function loadPolicyContext() {
  const index = await readVaultIndex();
  const normalizedHighTrust = new Set(index.highTrustOrigins.map((o) => normalizeOrigin(o)));
  return {
    policies: index.policies,
    defaultBehaviour: index.defaultBehaviour,
    aliasProviderConfig: index.aliasProviderConfig,
    aliasProviderConfigured: index.aliasProviderConfig.provider !== 'none',
    isHighTrustOrigin: (origin: string) =>
      getAutoSafeModeReason(origin) !== null || normalizedHighTrust.has(normalizeOrigin(origin)),
    // ADR-016's Synthetic derivation needs this, per site (ADR-024).
    siteSecret: (origin: string) => siteSecret(index, normalizeOrigin(origin)),
  };
}

// One entry per distinct fieldType actually present in `forms` -- two
// fields sharing a fieldType always share the same availability, so this
// avoids recomputing (and re-sending) the identical array once per field.
function computeAvailableResponses(
  forms: ClassifiedForm[],
  personalData: PersonalData,
): Partial<Record<PersonalDataFieldName, ResponseType[]>> {
  const result: Partial<Record<PersonalDataFieldName, ResponseType[]>> = {};
  for (const form of forms) {
    for (const field of form.fields) {
      if (!field.fieldType || result[field.fieldType]) continue;
      const recognized = { ...field, fieldType: field.fieldType };
      const hasRealValue = disclosedParts(recognized, 'real', personalData).length > 0;
      result[field.fieldType] = availableResponses(field.fieldType, hasRealValue);
    }
  }
  return result;
}

function computeAvailableCustomResponses(
  forms: ClassifiedForm[],
  personalData: PersonalData,
): Record<string, ResponseType[]> {
  const result: Record<string, ResponseType[]> = {};
  for (const { id } of forms.flatMap((form) => form.fields.flatMap((f) => f.customField ?? []))) {
    result[id] = availableCustomResponses(
      personalData.customFields?.some((f) => f.id === id) ?? false,
    );
  }
  return result;
}

// Same one-entry-per-distinct-fieldType convention as
// computeAvailableResponses above -- a known simplification: two fields
// sharing a fieldType but differing apparentlyRequired within the SAME
// form would share whichever's resolution came first. Rare in practice
// (two recognized fields of the same type on one form), and the
// AUTOMATIC path (background/policy/autoApply.ts) resolves each field
// instance independently, so this only affects the popup's pre-fill
// display, never an actual disclosure decision.
function computeResolvedActions(
  origin: string,
  forms: ClassifiedForm[],
  policyContext: Awaited<ReturnType<typeof loadPolicyContext>>,
): Partial<Record<PersonalDataFieldName, PolicyAction>> {
  const result: Partial<Record<PersonalDataFieldName, PolicyAction>> = {};
  for (const form of forms) {
    for (const field of form.fields) {
      if (!field.fieldType || result[field.fieldType]) continue;
      result[field.fieldType] = resolveFieldPolicy(
        origin,
        { ...field, fieldType: field.fieldType },
        policyContext.policies,
        policyContext.isHighTrustOrigin(origin),
        policyContext.aliasProviderConfigured,
        field.apparentlyRequired,
      );
      // 'debug', not 'info' -- same reasoning as autoApply.ts's own
      // per-field policy log: this is the popup-preview path's equivalent
      // of that same resolvePolicy call site, kept out of resolvePolicy
      // itself for the same purity reason.
      log('debug', 'Identity Firewall: policy resolved a field (popup path)', {
        origin,
        fieldType: field.fieldType,
        action: result[field.fieldType],
      });
    }
  }
  return result;
}

function computeDefaultActions(
  origin: string,
  forms: ClassifiedForm[],
  resolvedActions: Partial<Record<PersonalDataFieldName, PolicyAction>>,
  availableResponses: Partial<Record<PersonalDataFieldName, ResponseType[]>>,
  policyContext: Awaited<ReturnType<typeof loadPolicyContext>>,
): Partial<Record<PersonalDataFieldName, PolicyAction>> {
  const result: Partial<Record<PersonalDataFieldName, PolicyAction>> = {};
  for (const field of forms.flatMap((form) => form.fields)) {
    if (!field.fieldType || result[field.fieldType] || resolvedActions[field.fieldType] !== 'ask') {
      continue;
    }
    const action = defaultAction(
      policyContext.defaultBehaviour,
      origin,
      { ...field, fieldType: field.fieldType },
      policyContext.policies,
      policyContext.isHighTrustOrigin(origin),
      availableResponses[field.fieldType] ?? [],
    );
    if (action) result[field.fieldType] = action;
  }
  return result;
}

// Requires the vault to be unlocked -- getPersonalData()/readVaultIndex()
// both throw VaultLockedError otherwise, surfaced to the popup as a normal
// {ok:false} response. There's nothing meaningful this UI can show without
// PersonalData anyway (every response type either reads it or needs to
// know it's absent), so this isn't a workaround-able limitation.
export async function handleGetPendingRequest(
  message: GetPendingRequestMessage,
): Promise<GetPendingRequestResponse> {
  const state = await getSessionState();
  const record = state.originForms[normalizeOrigin(message.payload.origin)];

  const [personalData, policyContext] = await Promise.all([getPersonalData(), loadPolicyContext()]);
  // A form detected while the vault was locked knew no custom field yet.
  const forms = (record?.forms ?? []).map((form) =>
    withCustomFields(form, personalData.customFields ?? []),
  );

  // isHighTrustOrigin/resolvedActions are computed even when no form has
  // been detected this session (record is undefined, forms is empty) --
  // a /code-review finding: safe-mode status is a PERSISTENT per-origin
  // setting, not tied to session form-detection state, so the popup needs
  // to learn it (and show the warning banner) the moment it knows the
  // origin at all, not only once a form happens to exist. An empty
  // `forms` array already signals "nothing pending" via forms.length,
  // same as the previous `null` response did -- no caller distinguished
  // the two.
  const { origin } = message.payload;
  const availableResponses = computeAvailableResponses(forms, personalData);
  const resolvedActions = computeResolvedActions(origin, forms, policyContext);
  return {
    forms,
    autoFilled: record?.autoFilled ?? [],
    availableResponses,
    availableCustomResponses: computeAvailableCustomResponses(forms, personalData),
    resolvedActions,
    defaultActions: computeDefaultActions(
      origin,
      forms,
      resolvedActions,
      availableResponses,
      policyContext,
    ),
    isHighTrustOrigin: policyContext.isHighTrustOrigin(message.payload.origin),
    aliasReady:
      (await addyStatus(policyContext.aliasProviderConfig)).connected ||
      (await findSiteAlias(normalizeOrigin(message.payload.origin))) !== null,
  };
}

// Re-derives fieldType/sensitivity from the session's own already-classified
// record rather than trusting anything the client sends about a field's
// type -- the popup only ever sends { key -> ResponseType }, everything
// else about the field is looked up server-side, so a compromised/buggy
// popup can't smuggle in a fieldType the classifier never actually assigned.
export async function handleSubmitFieldDecisions(
  message: SubmitFieldDecisionsMessage,
): Promise<SubmitFieldDecisionsResponse> {
  const { origin, tabId, formIndex, decisions } = message.payload;

  // Re-confirms the tab is STILL on the origin these decisions were made
  // for, before resolving or relaying anything -- a /code-review finding:
  // if the tab navigates to a different site while the popup stays open
  // (e.g. a redirect, or the user following a link) and the user then
  // clicks Submit, this would otherwise resolve PersonalData for the OLD
  // origin and relay it via browser.tabs.sendMessage straight into the
  // NEW page -- a direct per-site isolation violation.
  await assertTabShowsOrigin(tabId, origin, 'autofill');

  const state = await getSessionState();
  const record = state.originForms[normalizeOrigin(origin)];
  const detected = record?.forms.find((f) => f.formIndex === formIndex);
  if (!detected) {
    throw new Error(`No pending request found for origin "${origin}", formIndex ${formIndex}`);
  }
  log('info', 'Identity Firewall: firewall processing submitted field decisions', {
    origin,
    formIndex,
    fieldCount: detected.fields.length,
  });

  const [personalData, policyContext] = await Promise.all([getPersonalData(), loadPolicyContext()]);
  const form = withCustomFields(detected, personalData.customFields ?? []);
  const { fills, requestedFields, deniedFields, aliasError } = await planFills(
    origin,
    [...form.fields.entries()],
    decisions,
    personalData,
    policyContext.siteSecret(origin),
  );

  // Creating an alias takes a network round trip; the tab may have moved on.
  await assertTabShowsOrigin(tabId, origin, 'autofill');

  // Tab-scoped via browser.tabs.sendMessage, not browser.runtime.sendMessage
  // -- this reaches the ONE tab's content script directly, never
  // background/router/dispatch.ts's own listener (that only ever receives
  // content-script/popup -> background traffic).
  const {
    values: resolvedValues,
    disclosedFields,
    customFields,
  } = await relayAutofill(tabId, formIndex, fills, true, normalizeOrigin(origin));
  await recordDisclosure(origin, requestedFields, disclosedFields, deniedFields, customFields);
  log('info', 'Identity Firewall: firewall applied field decisions', {
    origin,
    formIndex,
    disclosedCount: Object.keys(disclosedFields).length,
    deniedCount: deniedFields.length,
  });

  return { resolvedValues, aliasError };
}

/**
 * Works out the value of each decided field, for the popup's Submit and for a
 * button beside a field. A recognised field without a decision, or denied,
 * counts as denied. Throws on a response the field does not offer.
 */
export async function planFills(
  origin: string,
  fields: [number, ClassifiedField][],
  decisions: Record<string, ResponseType>,
  personalData: PersonalData,
  own: SiteSecret,
): Promise<{
  fills: PlannedFill[];
  requestedFields: PersonalDataFieldName[];
  deniedFields: PersonalDataFieldName[];
  aliasError?: string;
}> {
  const fills: PlannedFill[] = [];
  const requestedFields: PersonalDataFieldName[] = [];
  const deniedFields: PersonalDataFieldName[] = [];
  let aliasError: string | undefined;

  // for...of, not .forEach() -- a Synthetic value's derivation (ADR-016)
  // needs to be awaited now, which an async callback passed to forEach
  // would silently NOT do (forEach never awaits its callback's returned
  // promise), letting this function return before every field actually
  // finished resolving.
  for (const [fieldIndex, field] of fields) {
    if (field.customField) {
      const key = getFieldKey(field, fieldIndex);
      const responseType = decisions[key];
      if (!responseType || responseType === 'deny') continue;
      const custom = personalData.customFields?.find((f) => f.id === field.customField?.id);
      if (!custom || !availableCustomResponses(true).includes(responseType)) {
        throw new Error(`Response type "${responseType}" is not allowed for field "${key}"`);
      }
      const value = customFieldValue(field.options, custom.value);
      // Never the label or the value: this log is a plain exported file (ADR-019).
      log('debug', 'Identity Firewall: firewall resolved a custom field decision', {
        origin,
        responseType,
        disclosed: value !== null,
      });
      if (value !== null) {
        fills.push({
          key,
          fieldTypes: [],
          customLabel: custom.label,
          responseType: 'real',
          value,
        });
      }
      continue;
    }
    if (!field.fieldType) continue;
    const recognized = { ...field, fieldType: field.fieldType };
    const parts = partsOf(recognized);
    requestedFields.push(...parts);

    const key = getFieldKey(field, fieldIndex);
    const responseType = decisions[key];
    // No decision made for a recognized field, or an explicit Deny, both
    // count as denied for the Privacy Ledger -- "what does this site know
    // about me" should reflect that nothing was handed over either way.
    if (!responseType || responseType === 'deny') {
      deniedFields.push(...parts);
      continue;
    }

    const hasRealValue = disclosedParts(recognized, 'real', personalData).length > 0;
    const allowed = availableResponses(field.fieldType, hasRealValue);
    if (!allowed.includes(responseType)) {
      throw new Error(
        `Response type "${responseType}" is not allowed for field "${key}" (fieldType "${field.fieldType}")`,
      );
    }

    // This handler is the user's click, the one place an alias may be created.
    // A failure leaves this field empty, never filled with something else, and
    // the rest of the form is still filled.
    let value: string | null = null;
    if (responseType !== 'alias') {
      value = await generateResponseValue(
        recognized,
        responseType,
        personalData,
        normalizeOrigin(origin),
        own.rootSecret,
        own.salt,
      );
    } else if (aliasError === undefined) {
      try {
        value = await getOrCreateSiteAlias(normalizeOrigin(origin));
      } catch (err) {
        // A vault locked meanwhile still rejects: nothing could be recorded.
        if (err instanceof VaultLockedError || !(await getCachedUnlockKey())) {
          throw new VaultLockedError();
        }
        aliasError = err instanceof Error ? err.message : String(err);
        log('error', 'Identity Firewall: firewall could not get an alias', {
          origin,
          error: aliasError,
        });
      }
    }
    // SECURITY-SENSITIVE LOG CALL -- this log() call sits 6 lines from the
    // real disclosed value (`value`, above). It must NEVER be changed to
    // include `value` itself: this log is persisted to a plain,
    // unencrypted, user-exportable file (ADR-019) -- logging a real
    // PersonalData/synthetic value here would leak it into that file. Only
    // ever log the DECISION (fieldType + responseType + whether anything
    // was disclosed), never the VALUE.
    log('debug', 'Identity Firewall: firewall resolved a field decision', {
      origin,
      fieldType: field.fieldType,
      responseType,
      disclosed: value !== null,
    });
    if (value !== null) {
      fills.push({
        key,
        fieldTypes: disclosedParts(recognized, responseType, personalData),
        responseType,
        value,
      });
    } else {
      deniedFields.push(...parts);
    }
  }
  return { fills, requestedFields, deniedFields, aliasError };
}
