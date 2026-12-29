// Phase 3 M5 -- writes background's resolved field values back into the
// live page, the last step of browser-architecture.md's 7-step legacy
// pipeline ("Autofill: the resulting values are written into the form
// fields exactly as if the user had typed them").
//
// Setting element.value directly is invisible to a framework-controlled
// input (React, Vue): those track their own state via a wrapped setter,
// so a plain assignment updates the DOM node but never notifies the
// framework, and the framework's own re-render silently reverts it. The
// fix, used by every real-world autofill/extension-automation tool: call
// the native (unwrapped) property setter from the element's own prototype,
// then dispatch real input/change events so the page's own listeners
// (including a framework's synthetic event system, which listens at the
// document level) see the change exactly as if a person had typed it.

import { getFieldKey } from '../shared/fieldKey';
import type { AutofillFieldsMessage } from '../shared/messages';
import { normalizeOrigin } from '../shared/origin';
import { type DetectableFieldElement, getDetectableFields } from './formDetection';
import { isVisible, scrollToVisible } from './visibility';

// What this page's fill left in each field, kept in memory only. A field the
// user edits afterwards no longer matches, and counts as typed.
const written = new WeakMap<Element, string>();

export function wasFilledByExtension(el: DetectableFieldElement): boolean {
  return written.get(el) === el.value;
}

function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const prototype =
    el instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLSelectElement.prototype;

  const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(el, value);
  } else {
    // No known case reaches this fallback (all three prototypes define a
    // 'value' setter in every real DOM implementation) -- kept only so a
    // future, unexpected environment degrades to a plain assignment
    // instead of throwing.
    el.value = value;
  }

  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Applies one AUTOFILL_FIELDS message to the live document, skipping each
 * field that fails the visibility check -- automatic and click-driven alike. Only a
 * click-driven fill scrolls to a field first.
 * Every field is checked before the first one is written: writing runs the
 * page's listeners, which could reveal a hidden field just in time.
 * Returns the keys actually written, so background records and reports only
 * what really reached the page. Empty for a formIndex that no longer exists
 * (the tab may have navigated away between the request and the response).
 */
export function applyAutofill(doc: Document, message: AutofillFieldsMessage): string[] {
  const { origin, formIndex } = message.payload;
  // The tab may have navigated to another site since these values were resolved.
  if (origin !== undefined && normalizeOrigin(doc.location.href) !== origin) return [];
  const form = doc.forms[formIndex];
  if (!form) return [];

  const canSee = message.payload.userClicked ? scrollToVisible : isVisible;
  const approved = getDetectableFields(form).flatMap((field, index) => {
    const key = getFieldKey({ name: field.name || null, id: field.id || null }, index);
    const value = message.payload.values[key];
    return value !== undefined && canSee(field) ? [{ field, key, value }] : [];
  });
  for (const { field, value } of approved) {
    setNativeValue(field, value);
    // Read back: the page's own input mask may have reformatted it.
    written.set(field, field.value);
  }
  return approved.map(({ key }) => key);
}

/**
 * Writes a generated password into the clicked field and its confirmation,
 * after the user's click. A hidden, disabled or read-only field is left alone,
 * and nothing is written unless the clicked one can be.
 */
export function fillNewPassword(
  clicked: HTMLInputElement,
  targets: HTMLInputElement[],
  value: string,
): boolean {
  // All checked before the first write, as in applyAutofill.
  const approved = targets.filter((el) => !el.disabled && !el.readOnly && scrollToVisible(el));
  if (!approved.includes(clicked)) return false;
  for (const el of approved) {
    setNativeValue(el, value);
    written.set(el, el.value);
  }
  return true;
}
