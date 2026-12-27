// The buttons the content script draws beside each recognised field (ADR-029).
// Nothing here trusts the message's own claims about where it comes from: the
// browser's sender record has to show a content script in the top frame of a
// tab on that origin, and only the one chosen value is ever sent back.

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
import type { PersonalData } from '../../shared/vault-schema';
import { addyStatus } from '../alias/handler';
import { findSiteAlias } from '../alias/storage';
import { siteSecret } from '../identity/siteRoot';
import { log } from '../logging/handler';
import { recordDisclosure } from '../policy/ledger';
import { relayAutofill } from '../policy/relayAutofill';
import { getPersonalData } from '../vault/personalData/storage';
import { getCachedUnlockKey, readVaultIndex, vaultIndexExists } from '../vault/storage';
import { classifyForm, withCustomFields } from './classifier';
import { planFills } from './handler';
import { availableCustomResponses, availableResponses } from './responseAvailability';
import { disclosedParts } from './responseGenerator';

type Context = { sender: Browser.runtime.MessageSender };

const CHOICES: InPageChoice[] = ['real', 'alias', 'synthetic'];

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

function choicesFor(
  field: ClassifiedField,
  personalData: PersonalData,
  aliasReady: boolean,
): InPageChoice[] {
  const offered = field.customField
    ? availableCustomResponses(
        personalData.customFields?.some((f) => f.id === field.customField?.id) ?? false,
      )
    : field.fieldType
      ? availableResponses(
          field.fieldType,
          disclosedParts({ ...field, fieldType: field.fieldType }, 'real', personalData).length > 0,
        )
      : [];
  return CHOICES.filter((c) => offered.includes(c) && (c !== 'alias' || aliasReady));
}

async function isAliasReady(origin: CanonicalOrigin): Promise<boolean> {
  const index = await readVaultIndex();
  return (
    (await addyStatus(index.aliasProviderConfig)).connected ||
    (await findSiteAlias(origin)) !== null
  );
}

export async function handleGetInPageFields(
  message: GetInPageFieldsMessage,
  ctx: Context,
): Promise<GetInPageFieldsResponse> {
  const { origin, forms } = message.payload;
  senderTab(ctx.sender, origin);
  if (!(await vaultIndexExists())) return { vault: 'missing', fields: [] };

  if (!(await getCachedUnlockKey())) {
    const fields = forms.flatMap((form) =>
      classifyForm(form).fields.flatMap((field, index): InPageField[] =>
        field.fieldType
          ? [{ formIndex: form.formIndex, key: getFieldKey(field, index), choices: [] }]
          : [],
      ),
    );
    return { vault: 'locked', fields };
  }

  const personalData = await getPersonalData();
  const aliasReady = await isAliasReady(normalizeOrigin(origin));
  const fields = forms.flatMap((form) =>
    withCustomFields(classifyForm(form), personalData.customFields ?? []).fields.flatMap(
      (field, index): InPageField[] => {
        const choices = choicesFor(field, personalData, aliasReady);
        return choices.length > 0
          ? [{ formIndex: form.formIndex, key: getFieldKey(field, index), choices }]
          : [];
      },
    ),
  );
  return { vault: 'unlocked', fields };
}

// The content script has already checked that the click was the user's and
// that the button and the field are visible; it sends the form as it is now.
export async function handleInPageFill(
  message: InPageFillMessage,
  ctx: Context,
): Promise<InPageFillResponse> {
  const { key, choice } = message.payload;
  const tabId = senderTab(ctx.sender, message.payload.origin);
  const origin = normalizeOrigin(message.payload.origin);

  const [personalData, index] = await Promise.all([getPersonalData(), readVaultIndex()]);
  const form = withCustomFields(
    classifyForm(message.payload.form),
    personalData.customFields ?? [],
  );
  const fieldIndex = form.fields.findIndex((field, i) => getFieldKey(field, i) === key);
  const field = form.fields[fieldIndex];
  const aliasReady = await isAliasReady(origin);
  if (!field || !choicesFor(field, personalData, aliasReady).includes(choice)) {
    throw new Error(`"${choice}" is not offered for field "${key}"`);
  }

  const plan = await planFills(
    origin,
    [[fieldIndex, field]],
    { [key]: choice },
    personalData,
    siteSecret(index, origin),
  );
  // The content script drops the value if its page is no longer on `origin`.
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
  log('info', 'Identity Firewall: filled a field from the button beside it', {
    origin,
    formIndex: form.formIndex,
    responseType: choice,
    filled: key in values,
  });
  return { filled: key in values, ...(plan.aliasError && { aliasError: plan.aliasError }) };
}
