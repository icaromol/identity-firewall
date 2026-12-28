// The popup's answer is worked out per field, not per field type. Everything goes
// through the real detection and pending-request handlers.

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleGetPendingRequest } from '../../background/firewall/handler';
import { handleFormDetected } from '../../background/formDetection/handler';
import { setPolicy } from '../../background/policy/storage';
import { setPersonalData } from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { getFieldKey } from '../../shared/fieldKey';
import type { DetectedField } from '../../shared/messages';
import { useFirewallStore } from '../../stores/firewall.store';

const ORIGIN = 'https://site.example';

const field = (overrides: Partial<DetectedField>): DetectedField => ({
  tagName: 'input',
  type: 'text',
  name: null,
  id: null,
  required: false,
  autocomplete: null,
  ...overrides,
});

async function openPopup(forms: DetectedField[][]) {
  await handleFormDetected(
    {
      type: 'FORM_DETECTED',
      payload: {
        origin: ORIGIN,
        url: ORIGIN,
        detectedAt: 1,
        forms: forms.map((fields, formIndex) => ({
          formIndex,
          action: null,
          method: null,
          fields,
        })),
      },
    },
    { sender: {} } as Parameters<typeof handleFormDetected>[1],
  );
  const data = await handleGetPendingRequest({
    type: 'GET_PENDING_REQUEST',
    payload: { origin: ORIGIN },
  });
  const store = useFirewallStore();
  store.applyPendingRequestData(data);
  return data.forms.map((form) =>
    form.fields.map((f, i) => store.getDecision(form.formIndex, getFieldKey(f, i))),
  );
}

beforeEach(async () => {
  fakeBrowser.reset();
  setActivePinia(createPinia());
  await createRootIdentity('correct horse battery staple');
});

describe('one answer per field', () => {
  it('starts a required e-mail on an answer after an optional one in another form', async () => {
    const email = { type: 'email', name: 'email' };
    const starts = await openPopup([[field(email)], [field({ ...email, required: true })]]);
    expect(starts).toEqual([['deny'], ['alias']]);
  });

  it('starts a required phone on an answer after an optional one in the same form', async () => {
    const starts = await openPopup([
      [
        field({ type: 'tel', name: 'phone2' }),
        field({ type: 'tel', name: 'phone', required: true }),
      ],
    ]);
    expect(starts).toEqual([['deny', 'synthetic']]);
  });

  it('does not carry a street rule over to a whole address', async () => {
    await setPersonalData({ street: 'Rua Real', city: 'Cidade Real', postalCode: '01000' });
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'street', action: 'real' });
    const starts = await openPopup([
      [field({ name: 'address1', required: true }), field({ name: 'address', required: true })],
    ]);
    // The address is partly ruled: it asks, with a blank picker.
    expect(starts).toEqual([['real', undefined]]);
  });

  it('offers Real only to the joined field that has something real to give', async () => {
    await setPersonalData({ city: 'Cidade Real' });
    const starts = await openPopup([[field({ name: 'address1' }), field({ name: 'address' })]]);
    expect(starts).toEqual([['deny', 'deny']]);
    const store = useFirewallStore();
    const [street, address] = store.forms[0]?.fields ?? [];
    if (!street || !address) throw new Error('fields missing');
    expect(store.responsesFor(0, street, 0)).toEqual(['synthetic', 'persona', 'deny']);
    expect(store.responsesFor(0, address, 1)).toEqual(['real', 'synthetic', 'persona', 'deny']);
  });
});
