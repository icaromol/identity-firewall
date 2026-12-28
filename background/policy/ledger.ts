// Appends one PrivacyLedgerEntry to the vault index -- called from both
// the automatic path (background/formDetection/handler.ts, via
// autoApply.ts's computed result) and the manual path
// (background/firewall/handler.ts's handleSubmitFieldDecisions), so
// nothing this project can disclose -- automatically or by explicit user
// choice -- goes unrecorded. authorizationMethod is always null until
// Phase 5 wires biometric authorization.

import { normalizeOrigin } from '../../shared/origin';
import type { PersonalDataFieldName, ResponseType } from '../../shared/vault-schema';
import { updateVaultIndex } from '../vault/storage';
import type { FilledResult } from './relayAutofill';

export async function recordDisclosure(
  origin: string,
  requestedFields: PersonalDataFieldName[],
  disclosedFields: Partial<Record<PersonalDataFieldName, ResponseType>>,
  deniedFields: PersonalDataFieldName[],
  customFields: string[] = [],
  personas: FilledResult['personas'] = {},
): Promise<void> {
  const site = normalizeOrigin(origin);
  await updateVaultIndex((draft) => ({
    ...draft,
    // Outlives "delete records": the site keeps the values it was sent.
    ...(Object.values(disclosedFields).includes('synthetic') && {
      syntheticSites: [...new Set([...(draft.syntheticSites ?? []), site])],
    }),
    privacyLedger: [
      ...draft.privacyLedger,
      {
        origin: site,
        at: Date.now(),
        requestedFields,
        disclosedFields,
        deniedFields,
        ...(customFields.length > 0 && { customFields }),
        ...(Object.keys(personas).length > 0 && { personas }),
        authorizationMethod: null,
      },
    ],
  }));
}
