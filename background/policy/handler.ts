import type { Browser } from 'wxt/browser';
import type {
  DeleteAllRecordsMessage,
  DeletePolicyMessage,
  DeletePolicyResponse,
  DeleteRecordsResponse,
  DeleteSiteRecordsMessage,
  GetAllExposureMessage,
  GetAllExposureResponse,
  GetPoliciesMessage,
  GetPoliciesResponse,
  GetPrivacyLedgerMessage,
  GetPrivacyLedgerResponse,
  SetDefaultBehaviourMessage,
  SetDefaultBehaviourResponse,
  SetHighTrustOriginMessage,
  SetHighTrustOriginResponse,
  SetPolicyMessage,
  SetPolicyResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import {
  PERSONAL_DATA_FIELD_DEFAULT_ACTION,
  type PersonalDataFieldName,
  type ResponseType,
} from '../../shared/vault-schema';
import { assertExtensionPage } from '../extensionPageGuard';
import { availableResponses } from '../firewall/responseAvailability';
import { assertTabShowsOrigin } from '../tabOriginGuard';
import { getPersonalData } from '../vault/personalData/storage';
import { readVaultIndex } from '../vault/storage';
import { deletePolicy, setDefaultBehaviour, setHighTrustOrigin, setPolicy } from './storage';
import { deleteRecords } from './submissions';

// PERSONAL_DATA_FIELD_DEFAULT_ACTION is a Record keyed by every
// PersonalDataFieldName -- reusing its keys instead of a fourth hardcoded
// list of the same six field names, so this stays exhaustive automatically
// if a field is ever added there.
const PERSONAL_DATA_FIELD_NAMES = Object.keys(
  PERSONAL_DATA_FIELD_DEFAULT_ACTION,
) as PersonalDataFieldName[];

// Reads the vault index directly (not via storage.ts's own getPolicies(),
// which would independently call readVaultIndex() a second time) and
// derives `policies` from it, matching firewall/handler.ts's own
// loadPolicyContext() convention -- one decrypt per request, not two.
export async function handleGetPolicies(
  _message: GetPoliciesMessage,
): Promise<GetPoliciesResponse> {
  const [personalData, index] = await Promise.all([getPersonalData(), readVaultIndex()]);
  const perField = PERSONAL_DATA_FIELD_NAMES.map((fieldType) => [
    fieldType,
    availableResponses(fieldType, personalData[fieldType] !== undefined),
  ]);

  return {
    policies: index.policies,
    defaultBehaviour: index.defaultBehaviour,
    availableResponses: Object.fromEntries(perField) as Record<
      PersonalDataFieldName,
      ResponseType[]
    >,
  };
}

export async function handleSetPolicy(message: SetPolicyMessage): Promise<SetPolicyResponse> {
  return setPolicy(message.payload);
}

export async function handleSetDefaultBehaviour(
  message: SetDefaultBehaviourMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<SetDefaultBehaviourResponse> {
  assertExtensionPage(ctx.sender);
  return setDefaultBehaviour(message.payload.defaultBehaviour);
}

export async function handleDeletePolicy(
  message: DeletePolicyMessage,
): Promise<DeletePolicyResponse> {
  return deletePolicy(message.payload.scope, message.payload.fieldType);
}

// Re-verifies the tab is still on `origin` before acting (see
// tabOriginGuard.ts's own header comment) -- a /code-review finding:
// without it, a stale cached origin (the tab navigated away while the
// popup stayed open) could mark or unmark safe-mode for the wrong site.
export async function handleSetHighTrustOrigin(
  message: SetHighTrustOriginMessage,
): Promise<SetHighTrustOriginResponse> {
  const { origin, tabId, isHighTrust } = message.payload;

  await assertTabShowsOrigin(tabId, origin, 'change high-trust status');

  return setHighTrustOrigin(origin, isHighTrust);
}

export async function handleGetPrivacyLedger(
  message: GetPrivacyLedgerMessage,
): Promise<GetPrivacyLedgerResponse> {
  const normalized = normalizeOrigin(message.payload.origin);
  const { privacyLedger } = await readVaultIndex();
  return privacyLedger.filter((entry) => normalizeOrigin(entry.origin) === normalized);
}

// The Dashboard's view across every site. One read, so the ledger and the
// submission history always come from the same version of the vault.
export async function handleGetAllExposure(
  _message: GetAllExposureMessage,
): Promise<GetAllExposureResponse> {
  const { privacyLedger, submissionHistory } = await readVaultIndex();
  return { entries: privacyLedger, submissions: submissionHistory };
}

export async function handleDeleteSiteRecords(
  message: DeleteSiteRecordsMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<DeleteRecordsResponse> {
  assertExtensionPage(ctx.sender);
  await deleteRecords(normalizeOrigin(message.payload.origin));
}

export async function handleDeleteAllRecords(
  _message: DeleteAllRecordsMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<DeleteRecordsResponse> {
  assertExtensionPage(ctx.sender);
  await deleteRecords(null);
}
