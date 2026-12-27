// Implements docs/plans/phase-3-identity-firewall.md's "Key design
// decisions" #5 response-availability matrix, derived directly from
// data-model.md's sensitivity table and its explicit warning against
// fabricating highly-sensitive data (a fake CPF can break the user's own
// account or violate a legal requirement, not just "look bad").

import type { PersonalDataFieldName, ResponseType } from '../../shared/vault-schema';
import { PERSONAL_DATA_FIELD_SENSITIVITY } from '../../shared/vault-schema';

// A custom value is the user's own and unknown to the extension: it is shown
// as it is or withheld, never faked.
export function availableCustomResponses(hasValue: boolean): ResponseType[] {
  return hasValue ? ['real', 'deny'] : ['deny'];
}

export function availableResponses(
  fieldType: PersonalDataFieldName,
  hasRealValue: boolean,
): ResponseType[] {
  const sensitivity = PERSONAL_DATA_FIELD_SENSITIVITY[fieldType];

  // highlySensitive (nationalId) gets Real/Deny only -- no Synthetic, ever.
  let responses: ResponseType[] =
    sensitivity === 'highlySensitive' ? ['real', 'deny'] : ['real', 'synthetic', 'deny'];

  // Scoped to email only. Offered before addy.io is connected too: choosing it
  // is what asks the user to connect.
  if (fieldType === 'email') {
    responses = [...responses, 'alias'];
  }

  // 'Real' is only offered when there's something real to disclose.
  return hasRealValue ? responses : responses.filter((r) => r !== 'real');
}
