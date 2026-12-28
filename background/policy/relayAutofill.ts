import { browser } from 'wxt/browser';
import type { AutofillFieldsMessage } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import type { PersonalDataFieldName, PersonaRef, ResponseType } from '../../shared/vault-schema';

export interface PlannedFill {
  key: string;
  // What the value discloses: several for a joined full-name or address field.
  fieldTypes: PersonalDataFieldName[];
  /** Set for a custom field, which discloses no profile field. */
  customLabel?: string;
  responseType: ResponseType;
  value: string;
  /** Set for an identity: the parts it gave. The others were generated. */
  persona?: PersonaRef & { parts: PersonalDataFieldName[] };
}

export interface FilledResult {
  values: Record<string, string>;
  disclosedFields: Partial<Record<PersonalDataFieldName, ResponseType>>;
  /** The labels of the custom fields written. */
  customFields: string[];
  personas: Partial<Record<PersonalDataFieldName, PersonaRef>>;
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
  const result: FilledResult = { values: {}, disclosedFields: {}, customFields: [], personas: {} };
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
    for (const fieldType of fill.fieldTypes) {
      const persona = fill.persona;
      // The last fill of a field type decides which identity, if any, it names.
      delete result.personas[fieldType];
      if (persona && !persona.parts.includes(fieldType)) {
        result.disclosedFields[fieldType] = 'synthetic';
        continue;
      }
      result.disclosedFields[fieldType] = fill.responseType;
      if (persona) result.personas[fieldType] = { id: persona.id, name: persona.name };
    }
    if (fill.customLabel) result.customFields.push(fill.customLabel);
  }
  return result;
}
