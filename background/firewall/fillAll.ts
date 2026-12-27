// The "Fill with ID Firewall" button at the top of a form (ADR-030). It writes
// what the popup would have preselected for each field -- the Policy Engine's
// answer, then the default behaviour -- and never a highly sensitive field.

import type { Browser } from 'wxt/browser';
import { getFieldKey } from '../../shared/fieldKey';
import type {
  ClassifiedField,
  InPageFillAllMessage,
  InPageFillAllResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { PersonalData, ResponseType } from '../../shared/vault-schema';
import { PERSONAL_DATA_FIELD_SENSITIVITY } from '../../shared/vault-schema';
import { siteSecret } from '../identity/siteRoot';
import { log } from '../logging/handler';
import { defaultAction } from '../policy/defaultBehaviour';
import { recordDisclosure } from '../policy/ledger';
import { relayAutofill } from '../policy/relayAutofill';
import { resolveFieldPolicy } from '../policy/resolve';
import { getPersonalData } from '../vault/personalData/storage';
import { readVaultIndex } from '../vault/storage';
import { classifyForm, partsOf, withCustomFields } from './classifier';
import { loadPolicyContext, planFills } from './handler';
import { senderTab } from './inPage';
import { availableResponses } from './responseAvailability';
import { disclosedParts } from './responseGenerator';

type PolicyContext = Awaited<ReturnType<typeof loadPolicyContext>>;

// Inputs nobody types into, so there is nothing to fill by hand.
const NOT_TYPED_IN = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const MAX_LABEL = 60;

function labelOf(field: ClassifiedField): string {
  const label = field.label || field.name || field.id || '(no label)';
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL)}…` : label;
}

// What the popup starts a field on, or null where it starts blank or on Deny.
function preselected(
  origin: string,
  field: ClassifiedField,
  personalData: PersonalData,
  policy: PolicyContext,
): ResponseType | null {
  if (!field.fieldType) return null;
  const recognized = { ...field, fieldType: field.fieldType };
  if (
    partsOf(recognized).some((part) => PERSONAL_DATA_FIELD_SENSITIVITY[part] === 'highlySensitive')
  ) {
    return null;
  }
  const available = availableResponses(
    field.fieldType,
    disclosedParts(recognized, 'real', personalData).length > 0,
  );
  const isHighTrust = policy.isHighTrustOrigin(origin);
  let action = resolveFieldPolicy(
    origin,
    recognized,
    policy.policies,
    isHighTrust,
    policy.aliasProviderConfigured,
    field.apparentlyRequired,
  );
  if (action === 'ask') {
    action =
      defaultAction(
        policy.defaultBehaviour,
        origin,
        recognized,
        policy.policies,
        isHighTrust,
        available,
      ) ?? 'deny';
  }
  return action !== 'ask' && action !== 'deny' && available.includes(action) ? action : null;
}

export async function handleInPageFillAll(
  message: InPageFillAllMessage,
  ctx: { sender: Browser.runtime.MessageSender },
): Promise<InPageFillAllResponse> {
  const tabId = senderTab(ctx.sender, message.payload.origin);
  const origin = normalizeOrigin(message.payload.origin);

  const [personalData, index, policy] = await Promise.all([
    getPersonalData(),
    readVaultIndex(),
    loadPolicyContext(),
  ]);
  const form = withCustomFields(
    classifyForm(message.payload.form),
    personalData.customFields ?? [],
  );

  const decisions: Record<string, ResponseType> = {};
  form.fields.forEach((field, i) => {
    const response = preselected(origin, field, personalData, policy);
    if (response) decisions[getFieldKey(field, i)] = response;
  });

  const plan = await planFills(
    origin,
    [...form.fields.entries()],
    decisions,
    personalData,
    siteSecret(index, origin),
  );
  const { values, disclosedFields, customFields } = await relayAutofill(
    tabId,
    form.formIndex,
    plan.fills,
    true,
    origin,
  );
  await recordDisclosure(
    origin,
    plan.requestedFields,
    disclosedFields,
    plan.deniedFields,
    customFields,
  );

  const filled: string[] = [];
  const failed: string[] = [];
  const byHand: string[] = [];
  const radioGroups = new Set<string>();
  form.fields.forEach((field, i) => {
    const key = getFieldKey(field, i);
    if (key in values) {
      filled.push(labelOf(field));
    } else if (key in decisions) {
      failed.push(labelOf(field));
    } else if (field.apparentlyRequired && !(field.type && NOT_TYPED_IN.has(field.type))) {
      if (field.type === 'radio') {
        const group = field.name ?? field.label ?? String(i);
        if (radioGroups.has(group)) return;
        radioGroups.add(group);
      }
      byHand.push(labelOf(field));
    }
  });
  log('info', 'Identity Firewall: filled a form from the button above it', {
    origin,
    formIndex: form.formIndex,
    filled: filled.length,
    failed: failed.length,
    byHand: byHand.length,
  });
  return { filled, failed, byHand, ...(plan.aliasError && { aliasError: plan.aliasError }) };
}
