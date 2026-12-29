// Implements docs/plans/phase-3-identity-firewall.md's "Key design
// decisions" #5 response-availability matrix, as amended by ADR-032: every
// profile field can be faked, national ID included.

import type { PersonalDataFieldName, ResponseType } from '../../shared/vault-schema';

// A custom value is the user's own and unknown to the extension: it is shown
// as it is or withheld, never faked.
export function availableCustomResponses(hasValue: boolean): ResponseType[] {
  return hasValue ? ['real', 'deny'] : ['deny'];
}

export function availableResponses(
  fieldType: PersonalDataFieldName,
  hasRealValue: boolean,
): ResponseType[] {
  // Alias is scoped to email only. Offered before an alias service is connected too:
  // choosing it is what asks the user to connect. An identity answers every field,
  // with a generated value where it has none, whether or not one exists yet, so what
  // the page is offered says nothing about the identities.
  const responses: ResponseType[] = [
    'real',
    ...(fieldType === 'email' ? (['alias'] as const) : []),
    'synthetic',
    'persona',
    'deny',
  ];

  // 'Real' is only offered when there's something real to disclose.
  return hasRealValue ? responses : responses.filter((r) => r !== 'real');
}
