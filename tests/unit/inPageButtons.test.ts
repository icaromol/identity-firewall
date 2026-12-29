import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleGetInPageFields, handleInPageFill } from '../../background/firewall/inPage';
import { handleRuntimeMessage } from '../../background/router/dispatch';
import { createPersona, setDefaultPersona } from '../../background/vault/personalData/personas';
import { saveCustomField, setPersonalData } from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { clearCachedUnlockKey, readVaultIndex } from '../../background/vault/storage';
import { buttonBox, GAP, itemBox, menuOrigin } from '../../content/inPageLayout';
import type { DetectedForm, InPageChoice } from '../../shared/messages';

const ORIGIN = 'https://example.com';
const sender = { tab: { id: 7 }, frameId: 0, url: `${ORIGIN}/signup` } as never;
const ctx = { sender };

const field = (name: string, type = 'text') => ({
  tagName: 'input' as const,
  type,
  name,
  id: null,
  required: false,
  autocomplete: null,
});

const FORM: DetectedForm = {
  formIndex: 0,
  action: null,
  method: null,
  fields: [
    field('email', 'email'),
    field('first-name'),
    field('nationalId'),
    field('favourite-colour'),
  ],
};

function fieldsMessage(forms = [FORM]) {
  return { type: 'GET_IN_PAGE_FIELDS' as const, payload: { origin: ORIGIN, forms } };
}

// What the menu would have named for each key of FORM.
const DATA: Record<string, string> = {
  '0:email': 'email',
  '1:first-name': 'firstName',
  '2:nationalId': 'nationalId',
};

function fillMessage(key: string, choice: InPageChoice, data = DATA[key] ?? 'email') {
  return {
    type: 'IN_PAGE_FILL' as const,
    payload: { origin: ORIGIN, form: FORM, key, data, choice },
  };
}

// Replies like the content script: every key it was sent was written.
function contentWritesAll() {
  return vi
    .spyOn(fakeBrowser.tabs, 'sendMessage')
    .mockImplementation(async (_tabId, message) =>
      Object.keys((message as { payload: { values: object } }).payload.values),
    );
}

describe('GET_IN_PAGE_FIELDS', () => {
  beforeEach(() => fakeBrowser.reset());

  it('lists nothing while no vault exists', async () => {
    expect(await handleGetInPageFields(fieldsMessage(), ctx)).toEqual({
      vault: 'missing',
      fields: [],
      personas: [],
    });
  });

  it('lists the recognised fields without choices while the vault is locked', async () => {
    await createRootIdentity('correct horse battery staple');
    await clearCachedUnlockKey();

    const result = await handleGetInPageFields(fieldsMessage(), ctx);
    expect(result.vault).toBe('locked');
    expect(result.fields.map((f) => f.key)).toEqual(['0:email', '1:first-name', '2:nationalId']);
    expect(result.fields.every((f) => f.choices.length === 0)).toBe(true);
  });

  it('offers only Alias, Generated and ID that can work, never Real', async () => {
    await createRootIdentity('correct horse battery staple');
    await setPersonalData({ email: 'user@example.com' });

    const result = await handleGetInPageFields(fieldsMessage(), ctx);
    expect(result).toEqual({
      vault: 'unlocked',
      personas: [],
      fields: [
        // No alias: addy.io is not connected.
        {
          formIndex: 0,
          key: '0:email',
          choices: ['synthetic', 'persona'],
          data: 'email',
          name: 'E-mail',
          personaId: null,
        },
        {
          formIndex: 0,
          key: '1:first-name',
          choices: ['synthetic', 'persona'],
          data: 'firstName',
          name: 'First name',
          personaId: null,
        },
        {
          formIndex: 0,
          key: '2:nationalId',
          choices: ['synthetic', 'persona'],
          data: 'nationalId',
          name: 'National ID',
          personaId: null,
        },
      ],
    });
  });

  it('answers the same whatever is saved', async () => {
    await createRootIdentity('correct horse battery staple');
    const form: DetectedForm = {
      ...FORM,
      fields: [...FORM.fields, field('passport'), field('mother_name')],
    };
    const nothing = await handleGetInPageFields(fieldsMessage([form]), ctx);

    await setPersonalData({
      email: 'user@example.com',
      firstName: 'Ada',
      nationalId: '52998224725',
    });
    await saveCustomField({ label: 'Passport', value: 'X1' });
    await saveCustomField({ label: 'Mother name', value: 'Maria' });

    expect(await handleGetInPageFields(fieldsMessage([form]), ctx)).toEqual(nothing);
    expect(nothing.fields.map((f) => f.key)).not.toContain('4:passport');
  });

  it.each([
    ['no tab', { frameId: 0, url: `${ORIGIN}/` }],
    ['a subframe', { tab: { id: 7 }, frameId: 3, url: `${ORIGIN}/` }],
    ['another origin', { tab: { id: 7 }, frameId: 0, url: 'https://evil.example/' }],
  ])('refuses a sender with %s', async (_name, other) => {
    await createRootIdentity('correct horse battery staple');
    await expect(
      handleGetInPageFields(fieldsMessage(), { sender: other as never }),
    ).rejects.toThrow('NOT_ALLOWED');
  });
});

describe('IN_PAGE_FILL', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity('correct horse battery staple');
    await setPersonalData({ email: 'user@example.com', nationalId: '52998224725' });
  });

  it('sends only the chosen value to the sender tab and records it in the ledger', async () => {
    const relay = contentWritesAll();

    expect(await handleInPageFill(fillMessage('0:email', 'synthetic'), ctx)).toEqual({
      filled: true,
    });

    expect(relay).toHaveBeenCalledTimes(1);
    expect(relay).toHaveBeenCalledWith(7, {
      type: 'AUTOFILL_FIELDS',
      payload: {
        formIndex: 0,
        values: { '0:email': expect.any(String) },
        userClicked: true,
        origin: ORIGIN,
      },
    });
    expect((await readVaultIndex()).privacyLedger).toMatchObject([
      {
        origin: ORIGIN,
        requestedFields: ['email'],
        disclosedFields: { email: 'synthetic' },
        deniedFields: [],
      },
    ]);
  });

  it('fills a fake value that is not the real one', async () => {
    const relay = contentWritesAll();
    await handleInPageFill(fillMessage('0:email', 'synthetic'), ctx);
    const sent = relay.mock.calls[0]?.[1] as { payload: { values: Record<string, string> } };
    expect(sent.payload.values['0:email']).not.toBe('user@example.com');
    expect((await readVaultIndex()).privacyLedger[0]?.disclosedFields).toEqual({
      email: 'synthetic',
    });
  });

  it('fills a fake national ID, never the saved one', async () => {
    const relay = contentWritesAll();
    await handleInPageFill(fillMessage('2:nationalId', 'synthetic', 'nationalId'), ctx);
    const sent = relay.mock.calls[0]?.[1] as { payload: { values: Record<string, string> } };
    expect(sent.payload.values['2:nationalId']).toMatch(/^000\./);
    expect(JSON.stringify(relay.mock.calls)).not.toContain('52998224725');
  });

  it('marks the site as holding fake data for any field, not just e-mail', async () => {
    contentWritesAll();
    await handleInPageFill(fillMessage('1:first-name', 'synthetic'), ctx);
    expect((await readVaultIndex()).syntheticSites).toEqual([ORIGIN]);
  });

  it('fills from the chosen identity, and records its name, not its value', async () => {
    const relay = contentWritesAll();
    const { personas = [] } = await createPersona('Shopping', 'DE');
    const [persona] = personas;
    if (!persona) throw new Error('no identity');
    const message = fillMessage('1:first-name', 'persona');

    await handleInPageFill(
      { ...message, payload: { ...message.payload, personaId: persona.id } },
      ctx,
    );

    const sent = relay.mock.calls[0]?.[1] as { payload: { values: Record<string, string> } };
    expect(sent.payload.values['1:first-name']).toBe(persona.values.firstName);
    const [entry] = (await readVaultIndex()).privacyLedger;
    expect(entry?.disclosedFields).toEqual({ firstName: 'persona' });
    expect(entry?.personas).toEqual({ firstName: { id: persona.id, name: 'Shopping' } });
  });

  it('refuses ID without an identity, and writes nothing', async () => {
    const relay = contentWritesAll();
    await createPersona('Shopping', 'DE');
    await expect(handleInPageFill(fillMessage('1:first-name', 'persona'), ctx)).rejects.toThrow(
      'Choose the identity',
    );
    expect(relay).not.toHaveBeenCalled();
  });

  it('names the default identity, then the one the site was given', async () => {
    contentWritesAll();
    await createPersona('Shopping', 'DE');
    const { personas = [] } = await createPersona('Travel', 'FR');
    const [shopping, travel] = personas;
    if (!shopping || !travel) throw new Error('no identities');
    const ids = async () =>
      (await handleGetInPageFields(fieldsMessage(), ctx)).fields.map((f) => f.personaId);

    expect(await ids()).toEqual([null, null, null]);
    await setDefaultPersona(shopping.id);
    expect(await ids()).toEqual([shopping.id, shopping.id, shopping.id]);

    const message = fillMessage('1:first-name', 'persona');
    await handleInPageFill(
      { ...message, payload: { ...message.payload, personaId: travel.id } },
      ctx,
    );
    expect(await ids()).toEqual([travel.id, travel.id, travel.id]);
    expect((await handleGetInPageFields(fieldsMessage(), ctx)).personas).toEqual([
      { id: shopping.id, name: 'Shopping' },
      { id: travel.id, name: 'Travel' },
    ]);
  });

  it('writes a generated value for a field the identity has not got', async () => {
    const relay = contentWritesAll();
    const { personas = [] } = await createPersona('Shopping', 'DE');
    const persona = personas[0];
    if (!persona) throw new Error('no identity');
    const form: DetectedForm = { ...FORM, fields: [field('nationalId')] };
    const message = fillMessage('0:nationalId', 'persona', 'nationalId');

    await handleInPageFill(
      { ...message, payload: { ...message.payload, form, personaId: persona.id } },
      ctx,
    );

    const sent = relay.mock.calls[0]?.[1] as { payload: { values: Record<string, string> } };
    expect(sent.payload.values['0:nationalId']).toMatch(/^000\./);
    const [entry] = (await readVaultIndex()).privacyLedger;
    expect(entry?.disclosedFields).toEqual({ nationalId: 'synthetic' });
    expect(entry?.personas).toBeUndefined();
  });

  it('writes nothing into a select that offers nothing', async () => {
    const relay = contentWritesAll();
    const form: DetectedForm = {
      ...FORM,
      fields: [{ ...field('country'), tagName: 'select' as const, type: null, options: [] }],
    };
    const message = fillMessage('0:country', 'synthetic', 'country');

    expect(
      await handleInPageFill({ ...message, payload: { ...message.payload, form } }, ctx),
    ).toEqual({ filled: false });
    expect(relay).not.toHaveBeenCalled();
  });

  it('refuses a radio or a checkbox named like a profile field', async () => {
    const relay = contentWritesAll();
    for (const type of ['radio', 'checkbox']) {
      const form: DetectedForm = { ...FORM, fields: [field('email', type)] };
      expect((await handleGetInPageFields(fieldsMessage([form]), ctx)).fields).toEqual([]);
      const message = fillMessage('0:email', 'synthetic');
      await expect(
        handleInPageFill({ ...message, payload: { ...message.payload, form } }, ctx),
      ).rejects.toThrow('not offered');
    }
    expect(relay).not.toHaveBeenCalled();
  });

  it('records nothing as disclosed when the page did not take the value', async () => {
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(async () => []);
    expect(await handleInPageFill(fillMessage('0:email', 'synthetic'), ctx)).toEqual({
      filled: false,
    });
    expect((await readVaultIndex()).privacyLedger[0]?.disclosedFields).toEqual({});
  });

  it.each([
    ['0:email', 'alias'],
    ['3:favourite-colour', 'synthetic'],
    ['9:missing', 'synthetic'],
  ] as const)('refuses %s with %s, which it does not offer', async (key, choice) => {
    const relay = contentWritesAll();
    await expect(handleInPageFill(fillMessage(key, choice), ctx)).rejects.toThrow('not offered');
    expect(relay).not.toHaveBeenCalled();
  });

  it.each([
    ['0:email', 'nationalId'],
    ['2:nationalId', 'email'],
  ])('refuses %s when the menu had named %s', async (key, named) => {
    const relay = contentWritesAll();
    await expect(handleInPageFill(fillMessage(key, 'synthetic', named), ctx)).rejects.toThrow(
      'not offered',
    );
    expect(relay).not.toHaveBeenCalled();
  });

  it('refuses a message from a tab on another origin', async () => {
    const relay = contentWritesAll();
    const other = { tab: { id: 7 }, frameId: 0, url: 'https://evil.example/' } as never;
    await expect(
      handleInPageFill(fillMessage('0:email', 'synthetic'), { sender: other }),
    ).rejects.toThrow('NOT_ALLOWED');
    expect(relay).not.toHaveBeenCalled();
  });

  it('refuses while the vault is locked', async () => {
    const relay = contentWritesAll();
    await clearCachedUnlockKey();
    await expect(handleInPageFill(fillMessage('0:email', 'synthetic'), ctx)).rejects.toThrow(
      'VAULT_LOCKED',
    );
    expect(relay).not.toHaveBeenCalled();
  });

  const route = (message: unknown, from = sender) =>
    new Promise((resolve) => handleRuntimeMessage(message, from, resolve));

  it('refuses Real from the content script, and writes nothing', async () => {
    const relay = contentWritesAll();
    const real = { ...fillMessage('0:email', 'synthetic') };

    expect(await route({ ...real, payload: { ...real.payload, choice: 'real' } })).toEqual({
      ok: false,
      error: 'INVALID_MESSAGE',
    });
    // Nor does the handler itself, without the message schema in front of it.
    await expect(
      handleInPageFill(fillMessage('0:email', 'real' as InPageChoice), ctx),
    ).rejects.toThrow('not offered');
    expect(relay).not.toHaveBeenCalled();
    expect((await readVaultIndex()).privacyLedger).toEqual([]);
  });

  it("refuses the popup's Submit from a content script", async () => {
    const relay = contentWritesAll();
    const reply = await route({
      type: 'SUBMIT_FIELD_DECISIONS',
      payload: { origin: ORIGIN, tabId: 7, formIndex: 0, decisions: { '0:email': 'real' } },
    });
    expect(reply).toEqual({ ok: false, error: 'NOT_ALLOWED' });
    expect(relay).not.toHaveBeenCalled();
  });
});

describe('layout', () => {
  const field = { left: 100, top: 50, width: 200, height: 30 };

  it('puts the button right of the field, centred on it', () => {
    expect(buttonBox(field, 1280)).toEqual({ left: 300 + GAP, top: 51, width: 28, height: 28 });
  });

  it('shrinks the button beside a low field, so two rows of them do not overlap', () => {
    expect(buttonBox({ ...field, height: 21 }, 1280).height).toBe(22);
    expect(buttonBox({ ...field, height: 26 }, 1280).height).toBe(26);
    expect(buttonBox({ ...field, height: 48 }, 1280).height).toBe(28);
  });

  it('puts the button above the field when its right side is off screen', () => {
    expect(buttonBox(field, 310)).toEqual({ left: 272, top: 50 - 28 - GAP, width: 28, height: 28 });
  });

  it('puts the button below a field at the very top with no room on its right', () => {
    const top = { left: 0, top: 0, width: 1280, height: 30 };
    expect(buttonBox(top, 1280)).toEqual({ left: 1252, top: 30 + GAP, width: 28, height: 28 });
  });

  it('opens the menu above the button when the window ends first', () => {
    const button = { left: 304, top: 744, width: 22, height: 22 };
    expect(menuOrigin(button, 1280, 800, 104)).toEqual({ left: 304, top: 744 - GAP - 104 });
    expect(menuOrigin(button, 1280, 874, 104).top).toBe(744 + 22 + GAP);
    expect(menuOrigin(button, 1280, 800, 790).top).toBe(0);
  });

  it('stacks the menu choices under the button', () => {
    const menu = menuOrigin(buttonBox(field, 1280), 1280);
    expect(menu).toEqual({ left: 304, top: 51 + 28 + GAP });
    expect(itemBox(menu, 1).top - itemBox(menu, 0).top).toBe(46);
  });
});
