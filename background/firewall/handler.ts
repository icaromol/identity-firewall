import { getAutoSafeModeReason } from '../../shared/autoSafeMode';
import { getFieldKey, getPendingKey } from '../../shared/fieldKey';
import type {
  ClassifiedField,
  ClassifiedForm,
  GetPendingRequestMessage,
  GetPendingRequestResponse,
  PendingRequest,
  SubmitFieldDecisionsMessage,
  SubmitFieldDecisionsResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { PersonalData, PersonalDataFieldName, ResponseType } from '../../shared/vault-schema';
import { aliasStatus } from '../alias/handler';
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
import { personaIdFor, personaRefs, sitePersonaId } from './personaChoice';
import { availableCustomResponses, availableResponses } from './responseAvailability';
import {
  customFieldValue,
  disclosedParts,
  generatePersonaValue,
  generateResponseValue,
} from './responseGenerator';

export const NO_PERSONA = 'Choose the identity to fill the fields answered with ID.';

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
    privacyLedger: index.privacyLedger,
  };
}

// Each field is answered on its own: two of one type can differ in being
// required, in the parts they hold and in what is on file for those parts.
function computeFieldAnswers(
  origin: string,
  forms: ClassifiedForm[],
  personalData: PersonalData,
  policyContext: Awaited<ReturnType<typeof loadPolicyContext>>,
): Pick<
  PendingRequest,
  'availableResponses' | 'resolvedActions' | 'defaultActions' | 'personaIds'
> {
  const availableResponsesByKey: PendingRequest['availableResponses'] = {};
  const resolvedActions: PendingRequest['resolvedActions'] = {};
  const defaultActions: PendingRequest['defaultActions'] = {};
  const personaIds: PendingRequest['personaIds'] = {};
  const isHighTrust = policyContext.isHighTrustOrigin(origin);
  const site = sitePersonaId(origin, policyContext.privacyLedger, personalData);
  for (const form of forms) {
    for (const [index, field] of form.fields.entries()) {
      if (!field.fieldType) continue;
      const key = getPendingKey(form.formIndex, getFieldKey(field, index));
      const recognized = { ...field, fieldType: field.fieldType };
      const personaId = personaIdFor(
        origin,
        recognized,
        policyContext.policies,
        site,
        personalData,
      );
      if (personaId) personaIds[key] = personaId;
      const hasRealValue = disclosedParts(recognized, 'real', personalData).length > 0;
      const available = availableResponses(field.fieldType, hasRealValue);
      availableResponsesByKey[key] = available;
      const resolved = resolveFieldPolicy(
        origin,
        recognized,
        policyContext.policies,
        isHighTrust,
        policyContext.aliasProviderConfigured,
        field.apparentlyRequired,
      );
      resolvedActions[key] = resolved;
      // 'debug', not 'info' -- same reasoning as autoApply.ts's own
      // per-field policy log: this is the popup-preview path's equivalent
      // of that same resolvePolicy call site, kept out of resolvePolicy
      // itself for the same purity reason.
      log('debug', 'Identity Firewall: policy resolved a field (popup path)', {
        origin,
        fieldType: field.fieldType,
        action: resolved,
      });
      if (resolved !== 'ask') continue;
      const preselected = defaultAction(
        policyContext.defaultBehaviour,
        origin,
        recognized,
        policyContext.policies,
        isHighTrust,
        available,
      );
      if (preselected) defaultActions[key] = preselected;
    }
  }
  return {
    availableResponses: availableResponsesByKey,
    resolvedActions,
    defaultActions,
    personaIds,
  };
}

function computeAvailableCustomResponses(
  forms: ClassifiedForm[],
  personalData: PersonalData,
): Record<string, ResponseType[]> {
  const result: Record<string, ResponseType[]> = {};
  for (const form of forms) {
    for (const [index, field] of form.fields.entries()) {
      if (!field.customField) continue;
      const custom = personalData.customFields?.find((f) => f.id === field.customField?.id);
      result[getPendingKey(form.formIndex, getFieldKey(field, index))] = availableCustomResponses(
        custom !== undefined && customFieldValue(field.options, custom.value) !== null,
      );
    }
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
  return {
    forms,
    autoFilled: record?.autoFilled ?? [],
    availableCustomResponses: computeAvailableCustomResponses(forms, personalData),
    ...computeFieldAnswers(origin, forms, personalData, policyContext),
    isHighTrustOrigin: policyContext.isHighTrustOrigin(message.payload.origin),
    aliasReady:
      (await aliasStatus(policyContext.aliasProviderConfig)).connected ||
      (await findSiteAlias(normalizeOrigin(message.payload.origin))) !== null,
    personas: personaRefs(personalData),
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
  // A disclosure was approved for what the popup showed. If a field now takes
  // another value, nothing is filled and the user chooses again.
  const shown = message.payload.customFieldIds ?? {};
  const changed = form.fields.some((field, index) => {
    const key = getFieldKey(field, index);
    const responseType = decisions[key];
    return (
      responseType !== undefined && responseType !== 'deny' && shown[key] !== field.customField?.id
    );
  });
  if (changed) return { resolvedValues: {}, changed };

  const { fills, requestedFields, deniedFields, aliasError } = await planFills(
    origin,
    [...form.fields.entries()],
    decisions,
    personalData,
    policyContext.siteSecret(origin),
    message.payload.personaIds ?? {},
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
    personas,
  } = await relayAutofill(tabId, formIndex, fills, true, normalizeOrigin(origin));
  await recordDisclosure(
    origin,
    requestedFields,
    disclosedFields,
    deniedFields,
    customFields,
    personas,
  );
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
 * counts as denied. Throws on a response the field does not offer, and on a
 * field answered with ID without an identity of `personaIds`.
 */
export async function planFills(
  origin: string,
  fields: [number, ClassifiedField][],
  decisions: Record<string, ResponseType>,
  personalData: PersonalData,
  own: SiteSecret,
  personaIds: Record<string, string> = {},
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

    if (responseType === 'persona') {
      const persona = personalData.personas?.find((p) => p.id === personaIds[key]);
      if (!persona) throw new Error(NO_PERSONA);
      const { value, fromPersona } = await generatePersonaValue(
        recognized,
        persona,
        normalizeOrigin(origin),
        own.rootSecret,
        own.salt,
      );
      // Never the value, nor the identity's name: see the log call below.
      log('debug', 'Identity Firewall: firewall resolved a field decision', {
        origin,
        fieldType: field.fieldType,
        responseType,
        disclosed: value !== null,
      });
      if (value === null) {
        deniedFields.push(...parts);
        continue;
      }
      // An identity that has none of the parts gave nothing: it is a generated value.
      fills.push({
        key,
        fieldTypes: parts,
        value,
        ...(fromPersona.length > 0
          ? {
              responseType,
              persona: { id: persona.id, name: persona.name, parts: fromPersona },
            }
          : { responseType: 'synthetic' }),
      });
      continue;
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
