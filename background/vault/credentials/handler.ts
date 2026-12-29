import { type Browser, browser } from 'wxt/browser';
import { getFieldKey } from '../../../shared/fieldKey';
import type {
  AutofillFieldsMessage,
  ConfirmPendingCredentialMessage,
  ConfirmPendingCredentialResponse,
  DeleteCredentialMessage,
  DeleteCredentialResponse,
  DiscardPendingCredentialMessage,
  DiscardPendingCredentialResponse,
  FillCredentialMessage,
  FillCredentialResponse,
  GetCredentialMessage,
  GetCredentialResponse,
  GetPendingCredentialMessage,
  GetPendingCredentialResponse,
  GetSavedLoginsMessage,
  GetSavedLoginsResponse,
  PreviewCredentialFillMessage,
  PreviewCredentialFillResponse,
  SaveCredentialMessage,
  SaveCredentialResponse,
} from '../../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../../shared/origin';
import { type CredentialRecord, isAccount } from '../../../shared/vault-schema';
import { forgetNewAlias } from '../../alias/newAliases';
import { updateBadgeForTab } from '../../badge';
import { assertExtensionPage } from '../../extensionPageGuard';
import { detectLoginForm } from '../../firewall/loginDetector';
import { log } from '../../logging/handler';
import { getSessionState } from '../../session/state';
import { assertTabShowsOrigin } from '../../tabOriginGuard';
import { discardPending } from './discardPending';
import {
  clearPendingCredential,
  getPendingCredential,
  inCaptureOrder,
  setPendingCredential,
} from './pendingCapture';
import { deleteCredential, getCredentials, listSavedLogins, saveCredential } from './storage';

export async function handleGetCredential(
  message: GetCredentialMessage,
): Promise<GetCredentialResponse> {
  return getCredentials(normalizeOrigin(message.payload.origin));
}

export async function handleSaveCredential(
  message: SaveCredentialMessage,
): Promise<SaveCredentialResponse> {
  const origin = normalizeOrigin(message.payload.origin);
  return inCaptureOrder(async () => {
    const saved = await saveCredential(origin, message.payload.credential);
    // Saved already: a failure here must not report the save as failed.
    await keepSiteAlias(origin).catch((err) => {
      log('error', 'Identity Firewall: could not forget a saved alias', err);
    });
    return saved;
  });
}

// A site with a saved account keeps its alias: a Discard, of a capture already waiting or of a
// later one, must not turn it off.
async function keepSiteAlias(origin: CanonicalOrigin): Promise<void> {
  await forgetNewAlias(origin);
  const pending = await getPendingCredential(origin);
  if (pending?.alias) await setPendingCredential(origin, { ...pending, alias: false });
}

export async function handleGetSavedLogins(
  _message: GetSavedLoginsMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<GetSavedLoginsResponse> {
  assertExtensionPage(ctx.sender);
  return listSavedLogins();
}

export async function handleDeleteCredential(
  message: DeleteCredentialMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<DeleteCredentialResponse> {
  assertExtensionPage(ctx.sender);
  const { origin, kind, username } = message.payload;
  await deleteCredential(normalizeOrigin(origin), kind, username);
}

export async function handleGetPendingCredential(
  message: GetPendingCredentialMessage,
): Promise<GetPendingCredentialResponse> {
  return getPendingCredential(normalizeOrigin(message.payload.origin));
}

// tabId re-verification (tabOriginGuard.ts) -- a stale, cached origin (the
// tab navigated away while the popup stayed open) must never write a
// credential for the wrong site.
export async function handleConfirmPendingCredential(
  message: ConfirmPendingCredentialMessage,
): Promise<ConfirmPendingCredentialResponse> {
  const { origin, tabId } = message.payload;
  const normalizedOrigin = normalizeOrigin(origin);

  // Queued with the notice's answers: the capture is saved or discarded, never both.
  return inCaptureOrder(async () => {
    await assertTabShowsOrigin(tabId, origin, 'save credential');

    const pending = await getPendingCredential(normalizedOrigin);
    if (!pending) {
      throw new Error(`No pending credential to confirm for origin "${origin}"`);
    }

    const saved = await saveCredential(normalizedOrigin, {
      kind: 'password',
      username: pending.identifier,
      password: pending.password,
    });
    await clearPendingCredential(normalizedOrigin);
    // Saved already: a failure here must not report the save as failed.
    if (pending.alias) {
      await forgetNewAlias(normalizedOrigin).catch((err) => {
        log('error', 'Identity Firewall: could not forget a saved alias', err);
      });
    }
    await updateBadgeForTab(tabId, origin);

    return saved;
  });
}

export async function handleDiscardPendingCredential(
  message: DiscardPendingCredentialMessage,
): Promise<DiscardPendingCredentialResponse> {
  const { origin, tabId, capturedAt } = message.payload;
  const normalizedOrigin = normalizeOrigin(origin);
  return inCaptureOrder(async () => {
    const pending = await getPendingCredential(normalizedOrigin);
    // A newer capture than the one the popup shows is not the one refused.
    if (pending && pending.capturedAt !== capturedAt) return { stale: true };
    const result = pending ? await discardPending(normalizedOrigin, pending) : {};
    await updateBadgeForTab(tabId, origin);
    return result;
  });
}

// The form and fields a saved login goes into -- the one choice behind both
// Fill and the list the popup shows before it.
async function planCredentialFill(
  origin: string,
  credential: Extract<CredentialRecord, { kind: 'password' }>,
) {
  const sessionState = await getSessionState();
  const forms = sessionState.originForms[origin]?.forms ?? [];

  for (const form of forms) {
    const detected = detectLoginForm(form);
    if (!detected) continue;

    const wanted: [number | null, string | null][] = [
      [detected.identifierFieldIndex, credential.username],
      [detected.passwordFieldIndex, credential.password],
    ];
    const fields = wanted.flatMap(([index, value]) => {
      const field = index === null ? undefined : form.fields[index];
      if (index === null || !field || value === null) return [];
      return [{ index, field, key: getFieldKey(field, index), value }];
    });
    if (fields.length === 0) continue;

    return { formIndex: form.formIndex, fields: fields.sort((a, b) => a.index - b.index) };
  }

  return null;
}

export async function handlePreviewCredentialFill(
  message: PreviewCredentialFillMessage,
): Promise<PreviewCredentialFillResponse> {
  const origin = normalizeOrigin(message.payload.origin);
  const credential = (await getCredentials(origin)).find((c) =>
    isAccount(c, 'password', message.payload.username),
  );
  if (credential?.kind !== 'password') return [];

  const plan = await planCredentialFill(origin, credential);
  return plan?.fields.map(({ field }) => field.label || field.name || String(field.type)) ?? [];
}

// Phase 5 M5 -- reuses AUTOFILL_FIELDS (content/autofill.ts's existing
// native-setter mechanism, already proven for PersonalData fields in
// Phase 3) rather than inventing a second write-back message type.
// Targets the FIRST password-bearing form detectLoginForm recognizes on
// the page -- not gated to kind === 'login' specifically, unlike M4's
// automatic capture path: a person manually choosing to fill a specific
// saved credential is itself the confirmation that this is the right
// form, regardless of which side of the low-confidence login/signup
// heuristic it happens to fall on.
export async function handleFillCredential(
  message: FillCredentialMessage,
): Promise<FillCredentialResponse> {
  const { origin, tabId, credential } = message.payload;

  await assertTabShowsOrigin(tabId, origin, 'fill credential');

  if (credential.kind !== 'password') {
    // Nothing to autofill via a text value for a passkey -- out of scope
    // for this native-setter mechanism entirely.
    return { filled: false };
  }

  const plan = await planCredentialFill(normalizeOrigin(origin), credential);
  if (!plan) return { filled: false };

  const autofillMessage: AutofillFieldsMessage = {
    type: 'AUTOFILL_FIELDS',
    payload: {
      formIndex: plan.formIndex,
      values: Object.fromEntries(plan.fields.map(({ key, value }) => [key, value])),
      userClicked: true,
    },
  };
  // content/autofill.ts's applyAutofill reports back which fields it
  // actually wrote -- checked here rather than assumed, since
  // a stale cached formIndex/fieldKey (the live page changed since this
  // form was detected) would otherwise silently report success with
  // nothing actually filled (a /code-review finding).
  const applied = await browser.tabs.sendMessage(tabId, autofillMessage);
  return { filled: Array.isArray(applied) && applied.length > 0 };
}
