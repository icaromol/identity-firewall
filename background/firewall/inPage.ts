// The buttons the content script draws beside each recognised field (ADR-029).
// Nothing here trusts the message's own claims about where it comes from: the
// browser's sender record has to show a content script in the top frame of a
// tab on that origin, and only the one chosen value is ever sent back, never a
// real one. Custom fields stay in the popup. Nothing the page can see depends
// on what is saved.

import type { Browser } from 'wxt/browser';
import { getFieldKey } from '../../shared/fieldKey';
import type {
  ClassifiedField,
  GetInPageFieldsMessage,
  GetInPageFieldsResponse,
  InPageChoice,
  InPageField,
  InPageFillMessage,
  InPageFillResponse,
} from '../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../shared/origin';
import { PERSONAL_DATA_FIELD_LABELS } from '../../shared/vault-schema';
import { aliasStatus } from '../alias/handler';
import { findSiteAlias } from '../alias/storage';
import { siteSecret } from '../identity/siteRoot';
import { log } from '../logging/handler';
import { recordDisclosure } from '../policy/ledger';
import { relayAutofill } from '../policy/relayAutofill';
import { getPersonalData } from '../vault/personalData/storage';
import { getCachedUnlockKey, readVaultIndex, vaultIndexExists } from '../vault/storage';
import { classifyForm, partsOf } from './classifier';
import { planFills } from './handler';
import { personaIdFor, personaRefs, sitePersonaId } from './personaChoice';
import { availableResponses } from './responseAvailability';

type Context = { sender: Browser.runtime.MessageSender };

// Real is the popup's only, and Deny is not clicking.
const CHOICES: InPageChoice[] = ['alias', 'synthetic', 'persona'];

/** The tab the message came from, if a content script on `origin`'s top frame sent it. */
export function senderTab(sender: Browser.runtime.MessageSender, origin: string): number {
  const tabId = sender.tab?.id;
  if (
    tabId === undefined ||
    sender.frameId !== 0 ||
    !sender.url ||
    normalizeOrigin(sender.url) !== normalizeOrigin(origin)
  ) {
    throw new Error('NOT_ALLOWED');
  }
  return tabId;
}

function choicesFor(field: ClassifiedField, aliasReady: boolean): InPageChoice[] {
  const offered = field.fieldType ? availableResponses(field.fieldType, false) : [];
  return CHOICES.filter((c) => offered.includes(c) && (c !== 'alias' || aliasReady));
}

// The data a field asks for: what the menu names and, at fill time, must still be.
function dataOf(field: ClassifiedField): Pick<InPageField, 'data' | 'name'> | null {
  if (!field.fieldType) return null;
  const parts = partsOf({ ...field, fieldType: field.fieldType });
  return {
    data: parts.join('+'),
    name: parts.map((part) => PERSONAL_DATA_FIELD_LABELS[part]).join(', '),
  };
}

async function isAliasReady(origin: CanonicalOrigin): Promise<boolean> {
  const index = await readVaultIndex();
  return (
    (await aliasStatus(index.aliasProviderConfig)).connected ||
    (await findSiteAlias(origin)) !== null
  );
}

export async function handleGetInPageFields(
  message: GetInPageFieldsMessage,
  ctx: Context,
): Promise<GetInPageFieldsResponse> {
  const { origin, forms } = message.payload;
  senderTab(ctx.sender, origin);
  if (!(await vaultIndexExists())) return { vault: 'missing', fields: [], personas: [] };

  if (!(await getCachedUnlockKey())) {
    const fields = forms.flatMap((form) =>
      classifyForm(form).fields.flatMap((field, index): InPageField[] => {
        const data = dataOf(field);
        return data
          ? [
              {
                formIndex: form.formIndex,
                key: getFieldKey(field, index),
                choices: [],
                personaId: null,
                ...data,
              },
            ]
          : [];
      }),
    );
    return { vault: 'locked', fields, personas: [] };
  }

  const [personalData, { policies, privacyLedger }] = await Promise.all([
    getPersonalData(),
    readVaultIndex(),
  ]);
  const aliasReady = await isAliasReady(normalizeOrigin(origin));
  const site = sitePersonaId(origin, privacyLedger, personalData);
  const fields = forms.flatMap((form) =>
    classifyForm(form).fields.flatMap((field, index): InPageField[] => {
      const data = dataOf(field);
      if (!data || !field.fieldType) return [];
      const recognized = { ...field, fieldType: field.fieldType };
      return [
        {
          formIndex: form.formIndex,
          key: getFieldKey(field, index),
          choices: choicesFor(field, aliasReady),
          personaId: personaIdFor(origin, recognized, policies, site, personalData),
          ...data,
        },
      ];
    }),
  );
  return { vault: 'unlocked', fields, personas: personaRefs(personalData) };
}

// The content script has already checked that the click was the user's and
// that the button and the field are visible; it sends the form as it is now.
export async function handleInPageFill(
  message: InPageFillMessage,
  ctx: Context,
): Promise<InPageFillResponse> {
  const { key, data, choice, personaId } = message.payload;
  const tabId = senderTab(ctx.sender, message.payload.origin);
  const origin = normalizeOrigin(message.payload.origin);

  const [personalData, index] = await Promise.all([getPersonalData(), readVaultIndex()]);
  const form = classifyForm(message.payload.form);
  const fieldIndex = form.fields.findIndex((field, i) => getFieldKey(field, i) === key);
  const field = form.fields[fieldIndex];
  const aliasReady = await isAliasReady(origin);
  if (
    !field?.fieldType ||
    dataOf(field)?.data !== data ||
    !choicesFor(field, aliasReady).includes(choice)
  ) {
    throw new Error(`"${choice}" is not offered for field "${key}"`);
  }

  const plan = await planFills(
    origin,
    [[fieldIndex, field]],
    { [key]: choice },
    personalData,
    siteSecret(index, origin),
    personaId ? { [key]: personaId } : {},
  );
  // The content script drops the value if its page is no longer on `origin`.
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
  log('info', 'Identity Firewall: filled a field from the button beside it', {
    origin,
    formIndex: form.formIndex,
    responseType: choice,
    filled: key in values,
  });
  return { filled: key in values, ...(plan.aliasError && { aliasError: plan.aliasError }) };
}
