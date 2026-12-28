// The "Fill with ID Firewall" button at the top of a form (ADR-030). It writes
// what the popup would have preselected for each field -- the Policy Engine's
// answer, then the default behaviour -- except real data, which it never
// writes. Custom fields stay in the popup. Fields answered with ID take the
// site's or the default identity, or wait for the user to pick one.

import type { Browser } from 'wxt/browser';
import { getFieldKey } from '../../shared/fieldKey';
import type {
  ClassifiedField,
  InPageFillAllMessage,
  InPageFillAllResponse,
} from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';
import type { ResponseType } from '../../shared/vault-schema';
import { siteSecret } from '../identity/siteRoot';
import { log } from '../logging/handler';
import { defaultAction } from '../policy/defaultBehaviour';
import { recordDisclosure } from '../policy/ledger';
import { relayAutofill } from '../policy/relayAutofill';
import { resolveFieldPolicy } from '../policy/resolve';
import { getPersonalData } from '../vault/personalData/storage';
import { readVaultIndex } from '../vault/storage';
import { classifyForm } from './classifier';
import { loadPolicyContext, planFills } from './handler';
import { senderTab } from './inPage';
import { personaIdFor, sitePersonaId } from './personaChoice';
import { availableResponses } from './responseAvailability';

type PolicyContext = Awaited<ReturnType<typeof loadPolicyContext>>;

// Inputs nobody types into, so there is nothing to fill by hand.
const NOT_TYPED_IN = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const MAX_LABEL = 60;

function labelOf(field: ClassifiedField): string {
  const label = field.label || field.name || field.id || '(no label)';
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL)}…` : label;
}

// What the popup starts a field on, or null where it starts blank or on Deny.
// Real counts as available whether or not a value is saved, so what the button
// writes and lists tells the page nothing about what is saved.
function preselected(
  origin: string,
  field: ClassifiedField,
  policy: PolicyContext,
): ResponseType | null {
  if (!field.fieldType) return null;
  const recognized = { ...field, fieldType: field.fieldType };
  const available = availableResponses(field.fieldType, true);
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
  const form = classifyForm(message.payload.form);
  const decisions: Record<string, ResponseType> = {};
  const personaIds: Record<string, string> = {};
  const realKeys = new Set<string>();
  const site = sitePersonaId(origin, index.privacyLedger, personalData);
  let choosePersona = false;
  form.fields.forEach((field, i) => {
    const key = getFieldKey(field, i);
    const response = preselected(origin, field, policy);
    if (response === 'real') realKeys.add(key);
    else if (response) decisions[key] = response;
    if (response !== 'persona' || !field.fieldType) return;
    const recognized = { ...field, fieldType: field.fieldType };
    // The user's pick covers every ID field of the form, over any rule.
    const personaId =
      message.payload.personaId ??
      personaIdFor(origin, recognized, index.policies, site, personalData);
    if (personaId) personaIds[key] = personaId;
    else choosePersona = true;
  });
  // One identity per form: nothing is filled until the user picks it.
  if (choosePersona || new Set(Object.values(personaIds)).size > 1) {
    return { filled: [], failed: [], useIcon: [], byHand: [], choosePersona: true };
  }

  const plan = await planFills(
    origin,
    [...form.fields.entries()],
    decisions,
    personalData,
    siteSecret(index, origin),
    personaIds,
  );
  const { values, disclosedFields, customFields, personas } = await relayAutofill(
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
    personas,
  );

  const filled: string[] = [];
  const failed: string[] = [];
  const useIcon: string[] = [];
  const byHand: string[] = [];
  const radioGroups = new Set<string>();
  form.fields.forEach((field, i) => {
    const key = getFieldKey(field, i);
    if (key in values) {
      filled.push(labelOf(field));
      return;
    }
    if (key in decisions) {
      failed.push(labelOf(field));
      return;
    }
    const left = realKeys.has(key) ? useIcon : field.apparentlyRequired ? byHand : null;
    if (!left || field.settled || (field.type && NOT_TYPED_IN.has(field.type))) return;
    if (field.type === 'radio') {
      const group = field.name ?? field.label ?? String(i);
      if (radioGroups.has(group)) return;
      radioGroups.add(group);
    }
    left.push(labelOf(field));
  });
  log('info', 'Identity Firewall: filled a form from the button above it', {
    origin,
    formIndex: form.formIndex,
    filled: filled.length,
    failed: failed.length,
    useIcon: useIcon.length,
    byHand: byHand.length,
  });
  return {
    filled,
    failed,
    useIcon,
    byHand,
    ...(plan.aliasError && { aliasError: plan.aliasError }),
  };
}
