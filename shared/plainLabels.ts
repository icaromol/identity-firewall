import {
  PERSONAL_DATA_FIELD_LABELS,
  type PersonalDataFieldName,
  type PolicyAction,
  type SensitivityLevel,
} from './vault-schema';

export const RESPONSE_LABELS: Record<PolicyAction, string> = {
  real: 'Real',
  alias: 'Alias',
  synthetic: 'Fake',
  deny: 'Nothing',
  ask: 'Ask',
};

export const SENSITIVITY_LABELS: Record<SensitivityLevel, string> = {
  public: 'Public',
  private: 'Private',
  sensitive: 'Sensitive',
  highlySensitive: 'Highly sensitive',
};

export function fieldLabel(field: PersonalDataFieldName): string {
  return PERSONAL_DATA_FIELD_LABELS[field];
}
