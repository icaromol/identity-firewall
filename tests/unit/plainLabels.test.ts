import { describe, expect, it } from 'vitest';
import { CHOICE_TEXT } from '../../content/inPageButtons';
import { fieldLabel, RESPONSE_LABELS, SENSITIVITY_LABELS } from '../../shared/plainLabels';
import {
  PersonalDataFieldNameSchema,
  ResponseTypeSchema,
  SensitivityLevelSchema,
} from '../../shared/vault-schema';

describe('plain labels', () => {
  it('names every answer in words, never by its stored value', () => {
    expect(Object.keys(RESPONSE_LABELS).sort()).toEqual(
      [...ResponseTypeSchema.options, 'ask'].sort(),
    );
    expect(RESPONSE_LABELS).toEqual({
      real: 'Real',
      alias: 'Alias',
      synthetic: 'Fake',
      deny: 'Nothing',
      ask: 'Ask',
    });
  });

  it('names every sensitivity level in words', () => {
    expect(Object.keys(SENSITIVITY_LABELS).sort()).toEqual(
      [...SensitivityLevelSchema.options].sort(),
    );
    expect(SENSITIVITY_LABELS.sensitive).toBe('Sensitive');
    expect(SENSITIVITY_LABELS.highlySensitive).toBe('Highly sensitive');
  });

  it('names every field in words, never by its key', () => {
    expect(fieldLabel('firstName')).toBe('First name');
    for (const field of PersonalDataFieldNameSchema.options) {
      expect(fieldLabel(field)).toMatch(/^[A-Z][\p{L} -]*$/u);
      expect(fieldLabel(field)).not.toBe(field);
    }
  });

  it('is the wording the buttons in the page use', () => {
    expect(CHOICE_TEXT.alias.name).toBe(RESPONSE_LABELS.alias);
    expect(CHOICE_TEXT.synthetic.name).toBe(RESPONSE_LABELS.synthetic);
  });
});
