import type { Browser } from 'wxt/browser';
import { getFieldKey } from '../../shared/fieldKey';
import type {
  DetectedField,
  FilledField,
  FormDetectedMessage,
  FormSubmittedMessage,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import { findSiteAlias } from '../alias/storage';
import { tryLoadAutoApplyInputs, updateBadgeForTab } from '../badge';
import { classifyForm, isManaged, withCustomFields } from '../firewall/classifier';
import { detectLoginForm } from '../firewall/loginDetector';
import { log } from '../logging/handler';
import { computeAutoApply } from '../policy/autoApply';
import { recordDisclosure } from '../policy/ledger';
import { relayAutofill } from '../policy/relayAutofill';
import { recordFormDetection } from '../session/state';
import { getAppSettings } from '../settings/storage';
import { setAutoSaveNotice } from '../vault/credentials/autoSaveNotice';
import { setPendingCredential } from '../vault/credentials/pendingCapture';
import { saveCredential } from '../vault/credentials/storage';
import { VaultLockedError } from '../vault/storage';

// Typed inline as the sender shape itself, not imported from
// router/registry.ts's HandlerContext -- that would make this leaf
// handler module reach back into the router that composes it, purely for
// a type. dispatch.ts's own MessageSender parameter (the type's real
// origin) is typed the same inline way.
export async function handleFormDetected(
  message: FormDetectedMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<{ recorded: true }> {
  const { origin, forms, detectedAt } = message.payload;
  const autoApplyInputs = await tryLoadAutoApplyInputs();
  const customFields = autoApplyInputs?.personalData.customFields ?? [];
  const classified = forms.map((form) => withCustomFields(classifyForm(form), customFields));
  log('info', 'Identity Firewall: classified a detected form set', {
    origin,
    formCount: classified.length,
  });

  const tabId = ctx.sender.tab?.id;
  const { autoFillReal } = await getAppSettings();

  // The actual auto-apply SIDE EFFECTS (relay AUTOFILL_FIELDS, record a
  // disclosure) happen here, per-form, in this one pass -- and this same
  // pass also accumulates askCount, cached alongside `forms` (Phase 5 M4)
  // so background/badge.ts's updateBadgeForTab can read it back without
  // redoing this same decrypt-and-resolve work on every later
  // FORM_SUBMITTED/CONFIRM/DISCARD_PENDING_CREDENTIAL call, none of which
  // change what's recognized or how policy resolves it (a /code-review
  // finding).
  let askCount = 0;
  const autoFilled: FilledField[] = [];

  for (const form of classified) {
    if (!autoApplyInputs) {
      askCount += form.fields.filter(isManaged).length;
      continue;
    }

    // Read per form: the alias may be disabled while earlier forms are filled.
    const siteAlias = await findSiteAlias(normalizeOrigin(origin)).catch(() => null);
    const result = await computeAutoApply(origin, form, {
      policies: autoApplyInputs.policies,
      personalData: autoApplyInputs.personalData,
      isHighTrustOrigin: autoApplyInputs.isHighTrustOrigin(origin),
      aliasProviderConfigured: autoApplyInputs.aliasProviderConfigured,
      autoFillReal,
      ...autoApplyInputs.siteSecret(origin),
      siteAlias,
    });
    log('info', 'Identity Firewall: resolved auto-apply for a form', {
      origin,
      formIndex: form.formIndex,
      fullyResolved: result.fullyResolved,
      askCount: result.fullyResolved ? 0 : result.askCount,
    });

    if (!result.fullyResolved) {
      askCount += result.askCount;
      continue;
    }

    // Every recognized field on this form has a non-'ask' policy action --
    // act immediately, no popup involved (design decision 4), except for
    // real values and new aliases still waiting on a click. The Privacy Ledger entry is what
    // keeps this inspectable after the fact.
    askCount += result.pendingClickCount;
    const { values, disclosedFields } = await relayAutofill(
      tabId,
      form.formIndex,
      result.fills,
      false,
      normalizeOrigin(origin),
    );
    for (const [index, field] of form.fields.entries()) {
      const key = getFieldKey(field, index);
      const fill = result.fills.find((f) => f.key === key);
      if (!fill || !(key in values)) continue;
      autoFilled.push({
        formIndex: form.formIndex,
        label: field.label || String(fill.fieldTypes[0]),
        responseType: fill.responseType,
      });
    }
    if (Object.keys(disclosedFields).length > 0 || result.deniedFields.length > 0) {
      await recordDisclosure(origin, result.requestedFields, disclosedFields, result.deniedFields);
    }
  }

  await recordFormDetection(normalizeOrigin(origin), classified, detectedAt, askCount, autoFilled);

  if (tabId !== undefined) {
    await updateBadgeForTab(tabId, origin);
  }

  return { recorded: true };
}

// Phase 5 M4 -- captures a typed login on submit and stages it (never
// writes to the encrypted vault directly -- see pendingCapture.ts's own
// header comment). Re-runs detectLoginForm itself against the structural
// half of the submitted fields (value stripped) rather than trusting a
// content-script-side classification -- the same content-extracts/
// background-interprets boundary handleFormDetected already keeps.
//
// Phase 7 Part A M4 -- credentialSaveMode: 'auto' skips staging entirely
// and writes straight to the vault via the same saveCredential()
// CONFIRM_PENDING_CREDENTIAL already uses, so the popup's "Save this
// login?" prompt never appears in this mode. Falls back to the normal
// staging path if the vault happens to be locked at submit time --
// saveCredential needs the decrypted RootSecret to derive the site key,
// which a locked vault can't provide; staging (chrome.storage.session,
// no decryption needed) still gives the user a chance to save it once
// they unlock, rather than silently dropping the capture.
export async function handleFormSubmitted(
  message: FormSubmittedMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<{ captured: boolean }> {
  const settings = await getAppSettings();
  if (!settings.consentAccepted) return { captured: false };

  const { origin, fields } = message.payload;

  const structuralFields: DetectedField[] = fields.map(({ value: _value, ...field }) => field);
  const detected = detectLoginForm({
    formIndex: message.payload.formIndex,
    action: null,
    method: null,
    fields: structuralFields,
  });

  const password = detected ? fields[detected.passwordFieldIndex]?.value : undefined;
  if (!detected || !password) {
    // No password field detected, or it was submitted empty -- nothing
    // worth capturing either way.
    return { captured: false };
  }

  const identifierField =
    detected.identifierFieldIndex !== null ? fields[detected.identifierFieldIndex] : undefined;
  const identifier = identifierField?.value ?? null;

  const normalizedOrigin = normalizeOrigin(origin);
  const tabId = ctx.sender.tab?.id;

  if (settings.credentialSaveMode === 'auto') {
    try {
      await saveCredential(normalizedOrigin, { kind: 'password', username: identifier, password });
      await setAutoSaveNotice(normalizedOrigin);
      if (tabId !== undefined) {
        await updateBadgeForTab(tabId, origin);
      }
      return { captured: true };
    } catch (err) {
      if (!(err instanceof VaultLockedError)) throw err;
      // Vault locked -- fall through to staging below, same as 'ask' mode.
    }
  }

  await setPendingCredential(normalizedOrigin, {
    identifier,
    password,
    capturedAt: Date.now(),
  });

  if (tabId !== undefined) {
    await updateBadgeForTab(tabId, origin);
  }

  return { captured: true };
}
