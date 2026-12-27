import { browser } from 'wxt/browser';
import type { AutofillFieldsMessage } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import type { PersonalDataFieldName, ResponseType } from '../../shared/vault-schema';

export interface PlannedFill {
  key: string;
  // What the value discloses: several for a joined full-name or address field.
  fieldTypes: PersonalDataFieldName[];
  /** Set for a custom field, which discloses no profile field. */
  customLabel?: string;
  responseType: ResponseType;
  value: string;
}

export interface FilledResult {
  values: Record<string, string>;
  disclosedFields: Partial<Record<PersonalDataFieldName, ResponseType>>;
  /** The labels of the custom fields written. */
  customFields: string[];
}

// Relays the planned values to the tab and keeps only what the content script
// says it wrote -- the Privacy Ledger must never claim a disclosure that did
// not happen.
export async function relayAutofill(
  tabId: number | undefined,
  formIndex: number,
  fills: PlannedFill[],
  userClicked: boolean,
  origin: CanonicalOrigin,
): Promise<FilledResult> {
  const result: FilledResult = { values: {}, disclosedFields: {}, customFields: [] };
  if (tabId === undefined || fills.length === 0) return result;

  const message: AutofillFieldsMessage = {
    type: 'AUTOFILL_FIELDS',
    payload: {
      formIndex,
      values: Object.fromEntries(fills.map((f) => [f.key, f.value])),
      userClicked,
      origin,
    },
  };
  const reply: unknown = await browser.tabs.sendMessage(tabId, message);
  const filled = new Set(Array.isArray(reply) ? reply : []);

  for (const fill of fills) {
    if (!filled.has(fill.key)) continue;
    result.values[fill.key] = fill.value;
    for (const fieldType of fill.fieldTypes) result.disclosedFields[fieldType] = fill.responseType;
    if (fill.customLabel) result.customFields.push(fill.customLabel);
  }
  return result;
}
