import { describe, expect, it } from 'vitest';
import { CHOICE_TEXT } from '../../content/inPageButtons';
import { answerLabel, fieldLabel, RESPONSE_LABELS } from '../../shared/plainLabels';
import { PersonalDataFieldNameSchema, ResponseTypeSchema } from '../../shared/vault-schema';

describe('plain labels', () => {
  it('names every answer in words, never by its stored value', () => {
    expect(Object.keys(RESPONSE_LABELS).sort()).toEqual(
      [...ResponseTypeSchema.options, 'ask'].sort(),
    );
    expect(RESPONSE_LABELS).toEqual({
      real: 'Real',
      alias: 'Alias',
      synthetic: 'Generated',
      persona: 'ID',
      deny: 'Nothing',
      ask: 'Ask',
    });
  });

  it('names the identity an answer came from', () => {
    expect(answerLabel('persona', 'Shopping')).toBe('ID "Shopping"');
    expect(answerLabel('synthetic')).toBe('Generated');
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
    expect(CHOICE_TEXT.persona.name).toBe(RESPONSE_LABELS.persona);
  });
});
