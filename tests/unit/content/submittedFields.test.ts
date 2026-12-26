// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAutofill, wasFilledByExtension } from '../../../content/autofill';
import { fieldLabel, HIDDEN_LABEL, typedValues } from '../../../content/fieldLabel';
import { buildFieldsSubmittedMessage, getDetectableFields } from '../../../content/formDetection';
import { MAX_LABEL_LENGTH } from '../../../shared/label';

// jsdom has no layout; visibility is covered by the e2e suite.
vi.mock('../../../content/visibility', () => ({
  isVisible: () => true,
  scrollToVisible: () => true,
}));

beforeEach(() => {
  document.body.innerHTML = '';
});

function form(html: string): HTMLFormElement {
  document.body.innerHTML = `<form>${html}</form>`;
  return document.forms[0] as HTMLFormElement;
}

function sentLabels(target: HTMLFormElement): string[] {
  const message = buildFieldsSubmittedMessage(target, 'https://example.com', () => false);
  return message?.payload.fields.map((f) => f.label) ?? [];
}

describe('fieldLabel', () => {
  const only = (html: string) => {
    const [field] = getDetectableFields(form(html));
    if (!field) throw new Error('no field');
    return fieldLabel(field, []);
  };

  it('reads a wrapping label without the value held inside it', () => {
    expect(only('<label>Notes <textarea>private default</textarea></label>')).toBe('Notes');
    expect(only('<label>Plan <select><option>Secret plan</option></select></label>')).toBe('Plan');
  });

  it('falls back through aria-labelledby, aria-label, placeholder and name', () => {
    expect(only('<span id="l">From span</span><input aria-labelledby="l">')).toBe('From span');
    expect(only('<input aria-label="Aria" placeholder="Hint">')).toBe('Aria');
    expect(only('<input placeholder="Hint" name="n">')).toBe('Hint');
    expect(only('<input name="n">')).toBe('n');
  });

  it('strips markup and control characters and caps the length', () => {
    expect(only('<input aria-label="<img src=x>Name\u0007">')).toBe('Name');
    expect(only(`<input aria-label="${'a'.repeat(500)}">`)).toHaveLength(MAX_LABEL_LENGTH);
  });

  it('names a radio by its group, not by the chosen option', () => {
    expect(
      only(
        '<fieldset><legend>Status</legend><label><input type="radio">Positive</label></fieldset>',
      ),
    ).toBe('Status');
  });

  it('keeps the label first seen, and hides one that echoes a typed value', () => {
    const target = form('<label for="a">Name</label><input id="a"><input aria-label="Other">');
    const fields = getDetectableFields(target);
    for (const field of fields) fieldLabel(field, typedValues(fields));
    (fields[0] as HTMLInputElement).value = 'Fulana';
    (fields[1] as HTMLInputElement).value = 'x';
    (document.querySelector('label') as HTMLLabelElement).textContent = 'Fulana is taken';
    expect(sentLabels(target)).toEqual(['Name', 'Other']);

    const echoed = form('<input aria-label="Hello fulana@example.com"><input name="e">');
    (echoed.elements.namedItem('e') as HTMLInputElement).value = 'Fulana@Example.com';
    (echoed.elements[0] as HTMLInputElement).value = 'z';
    expect(sentLabels(echoed)).toEqual(['Hello …', 'e']);
  });

  it('removes addresses and long or masked numbers, and keeps ordinary labels', () => {
    expect(only('<input aria-label="Code sent to a.b+c@example.com">')).toBe('Code sent to …');
    expect(only('<input aria-label="Phone +551****4321">')).toBe('Phone …');
    expect(only('<input aria-label="Card •••• 4321">')).toBe('Card …');
    expect(only('<input aria-label="CPF 123.456.789-09">')).toBe('CPF …');
    expect(only(`<input aria-label="${'x'.repeat(70)} someone@example.com">`)).not.toContain('@');
    for (const label of ['Work email', 'Address line 2', 'ZIP code (4 digits)']) {
      expect(only(`<input aria-label="${label}">`)).toBe(label);
    }
  });

  it('hides chosen options, short values and punctuated echoes', () => {
    const target = form(`
      <select aria-label="Selected: Sentinelandia"><option>Sentinelandia</option></select>
      <input aria-label="Age: 42" value="42">
      <input aria-label="Room 1420" value="Ana-Maria">
      <input aria-label="Hi ana maria!">
      <select aria-label="Address line 2"><option value="2">Two rooms</option></select>`);
    expect(sentLabels(target)).toEqual([HIDDEN_LABEL, HIDDEN_LABEL, 'Room 1420', 'Address line 2']);
    (target.elements[3] as HTMLInputElement).value = 'z';
    expect(sentLabels(target)[3]).toBe(HIDDEN_LABEL);
  });

  it('hides a label that names what an earlier form of the page sent', () => {
    sentLabels(form('<input name="nick" value="Zequinha Teste">'));
    expect(sentLabels(form('<input aria-label="Welcome, Zequinha Teste" value="1">'))).toEqual([
      HIDDEN_LABEL,
    ]);
  });
});

describe('buildFieldsSubmittedMessage', () => {
  it('names the data type of each field, and none for a tick or a password', () => {
    const target = form(`
      <input type="email" value="a@example.com">
      <input name="telefone" value="1">
      <input name="notes" value="x">
      <input name="reset_email" type="password" value="p">
      <input name="email_optin" type="checkbox" checked>`);
    const message = buildFieldsSubmittedMessage(target, 'https://example.com', () => false);

    expect(message?.payload.fields.map((f) => f.dataType)).toEqual([
      'email',
      'phone',
      null,
      null,
      null,
    ]);
  });

  it('lists only fields that send data, and never their values', () => {
    const target = form(`
      <input name="text" value="typed-secret">
      <input name="password" type="password" value="hunter2hunter2">
      <input name="empty">
      <input name="hidden" type="hidden" value="token">
      <input name="off" disabled value="x">
      <input name="unchecked" type="checkbox">
      <input name="checked" type="checkbox" checked>
      <input type="submit" value="Go">`);
    const message = buildFieldsSubmittedMessage(target, 'https://example.com/a', () => false);

    expect(message?.payload.fields.map((f) => f.label)).toEqual(['text', 'password', 'checked']);
    expect(JSON.stringify(message)).not.toMatch(/typed-secret|hunter2|token/);
  });

  it('marks a filled field as typed once the user changes it', () => {
    const target = form('<input name="email"><input name="other" value="mine">');
    const field = target.elements[0] as HTMLInputElement;
    applyAutofill(document, {
      type: 'AUTOFILL_FIELDS',
      payload: { formIndex: 0, values: { '0:email': 'alias@example.com' } },
    });
    const marks = () =>
      buildFieldsSubmittedMessage(
        target,
        'https://example.com',
        wasFilledByExtension,
      )?.payload.fields.map((f) => f.filledByExtension);

    expect(marks()).toEqual([true, false]);
    field.value = 'edited@example.com';
    expect(marks()).toEqual([false, false]);
  });
});
