import {
  PERSONAL_DATA_FIELD_LABELS,
  type PersonalDataFieldName,
  type PolicyAction,
} from './vault-schema';

export const RESPONSE_LABELS: Record<PolicyAction, string> = {
  real: 'Real',
  alias: 'Alias',
  synthetic: 'Generated',
  persona: 'ID',
  deny: 'Nothing',
  ask: 'Ask',
};

/** An answer as the user reads it: one from an identity names the identity. */
export function answerLabel(answer: PolicyAction, personaName?: string): string {
  return personaName ? `${RESPONSE_LABELS[answer]} "${personaName}"` : RESPONSE_LABELS[answer];
}

export function fieldLabel(field: PersonalDataFieldName): string {
  return PERSONAL_DATA_FIELD_LABELS[field];
}
