import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleInPageFillAll } from '../../background/firewall/fillAll';
import {
  setDefaultBehaviour,
  setHighTrustOrigin,
  setPolicy,
} from '../../background/policy/storage';
import { handleRuntimeMessage } from '../../background/router/dispatch';
import { createPersona, setDefaultPersona } from '../../background/vault/personalData/personas';
import { setPersonalData } from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { clearCachedUnlockKey, readVaultIndex } from '../../background/vault/storage';
import { report } from '../../content/inPageButtons';
import {
  FORM_BUTTON_HEIGHT,
  FORM_BUTTON_WIDTH,
  formButtonBox,
  GAP,
} from '../../content/inPageLayout';
import type { DetectedForm, InPageFillAllMessage } from '../../shared/messages';

const ORIGIN = 'https://example.com';
const sender = { tab: { id: 7 }, frameId: 0, url: `${ORIGIN}/signup` } as never;
const ctx = { sender };

const field = (name: string, label: string, type = 'text', required = true) => ({
  tagName: 'input' as const,
  type,
  name,
  id: null,
  required,
  autocomplete: null,
  label,
});

const FORM: DetectedForm = {
  formIndex: 0,
  action: null,
  method: null,
  fields: [
    field('first-name', 'First name'),
    field('last-name', 'Last name'),
    field('nationalId', 'National ID'),
    field('favourite-colour', 'Favourite colour'),
    field('phone', 'Phone', 'tel', false),
  ],
};

function message(form = FORM): InPageFillAllMessage {
  return { type: 'IN_PAGE_FILL_ALL', payload: { origin: ORIGIN, form } };
}

// Replies like the content script: every key it was sent was written, unless
// `takes` says otherwise.
function contentWritesAll(takes: (keys: string[]) => string[] = (keys) => keys) {
  return vi
    .spyOn(fakeBrowser.tabs, 'sendMessage')
    .mockImplementation(async (_tabId, sent) =>
      takes(Object.keys((sent as { payload: { values: object } }).payload.values)),
    );
}

function sentValues(relay: ReturnType<typeof contentWritesAll>): Record<string, string> {
  const sent = relay.mock.calls[0]?.[1] as { payload: { values: Record<string, string> } };
  return sent?.payload.values ?? {};
}

const fillAll = () => handleInPageFillAll(message(), ctx);

const SAVED = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  nationalId: '52998224725',
  phone: '+15550100',
};

describe('IN_PAGE_FILL_ALL', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity('correct horse battery staple');
    await setPersonalData(SAVED);
  });

  it('writes no real data: it lists those fields for the toolbar button', async () => {
    await setDefaultBehaviour('real');
    const relay = contentWritesAll();

    const reply = await fillAll();

    expect(relay).not.toHaveBeenCalled();
    expect(reply).toEqual({
      filled: [],
      failed: [],
      useIcon: ['First name', 'Last name'],
      byHand: ['National ID', 'Favourite colour'],
    });
    expect((await readVaultIndex()).privacyLedger[0]?.disclosedFields).toEqual({});
  });

  it('waits for the user to pick the identity, then fills every ID field from it', async () => {
    await setDefaultBehaviour('persona');
    const { personas = [] } = await createPersona('Shopping', 'US');
    const persona = personas[0];
    if (!persona) throw new Error('no identity');
    const relay = contentWritesAll();

    expect(await fillAll()).toEqual({
      filled: [],
      failed: [],
      useIcon: [],
      byHand: [],
      choosePersona: true,
    });
    expect(relay).not.toHaveBeenCalled();

    const picked = message();
    const reply = await handleInPageFillAll(
      { ...picked, payload: { ...picked.payload, personaId: persona.id } },
      ctx,
    );
    expect(reply.filled).toEqual(['First name', 'Last name', 'National ID']);
    expect(sentValues(relay)).toMatchObject({
      '0:first-name': persona.values.firstName,
      '1:last-name': persona.values.lastName,
    });
    const [entry] = (await readVaultIndex()).privacyLedger;
    expect(entry?.disclosedFields).toEqual({
      firstName: 'persona',
      lastName: 'persona',
      nationalId: 'synthetic',
    });
    expect(entry?.personas?.firstName).toEqual({ id: persona.id, name: 'Shopping' });
  });

  it('uses the default identity at once', async () => {
    await setDefaultBehaviour('persona');
    const { personas = [] } = await createPersona('Shopping', 'US');
    const persona = personas[0];
    if (!persona) throw new Error('no identity');
    await setDefaultPersona(persona.id);
    const relay = contentWritesAll();

    expect((await fillAll()).choosePersona).toBeUndefined();
    expect(sentValues(relay)['0:first-name']).toBe(persona.values.firstName);
  });

  it('writes the fake answers and leaves empty the one a rule says is real', async () => {
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'firstName', action: 'real' });
    const relay = contentWritesAll();

    const reply = await fillAll();

    expect(Object.keys(sentValues(relay))).toEqual(['1:last-name', '2:nationalId']);
    expect(reply.filled).toEqual(['Last name', 'National ID']);
    expect(reply.useIcon).toEqual(['First name']);
    expect(reply.failed).toEqual([]);
    expect(JSON.stringify(relay.mock.calls)).not.toContain('Ada');
  });

  it.each(['real', 'aliasAndFake'] as const)(
    'does and says the same whatever is saved, under default %s',
    async (behaviour) => {
      await setDefaultBehaviour(behaviour);
      await setPolicy({ scope: { kind: 'global' }, fieldType: 'lastName', action: 'real' });
      const relay = contentWritesAll();
      const saved = await fillAll();
      const written = sentValues(relay);

      const cleared = await setPersonalData({
        firstName: '',
        lastName: '',
        nationalId: '',
        phone: '',
      });
      expect(Object.values(cleared).join('')).toBe('');
      relay.mockClear();

      expect(await fillAll()).toEqual(saved);
      expect(sentValues(relay)).toEqual(written);
    },
  );

  it('fills a fake value under the default Alias and fake, never the real one', async () => {
    const relay = contentWritesAll();
    const reply = await fillAll();
    const values = sentValues(relay);
    expect(Object.keys(values)).toEqual(['0:first-name', '1:last-name', '2:nationalId']);
    expect(values['0:first-name']).not.toBe('Ada');
    expect(values['1:last-name']).not.toBe('Lovelace');
    expect(values['2:nationalId']).toMatch(/^000\./);
    expect(reply.filled).toEqual(['First name', 'Last name', 'National ID']);
  });

  it('never writes a real national ID, not even through a rule that says Real', async () => {
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'nationalId', action: 'real' });
    const relay = contentWritesAll();

    const reply = await fillAll();

    expect(Object.keys(sentValues(relay))).not.toContain('2:nationalId');
    expect(JSON.stringify(relay.mock.calls)).not.toContain('52998224725');
    expect(reply.byHand).toContain('National ID');
  });

  it('leaves an optional field alone', async () => {
    const relay = contentWritesAll();
    const reply = await fillAll();
    expect(Object.keys(sentValues(relay))).not.toContain('4:phone');
    expect(reply.useIcon).toEqual([]);
  });

  it('does not list a field the page says is already dealt with', async () => {
    await setDefaultBehaviour('real');
    const settled = new Set(['first-name', 'favourite-colour']);
    contentWritesAll();

    const reply = await handleInPageFillAll(
      message({
        ...FORM,
        fields: FORM.fields.map((f) => ({ ...f, settled: settled.has(f.name ?? '') })),
      }),
      ctx,
    );

    expect(reply.useIcon).toEqual(['Last name']);
    expect(reply.byHand).toEqual(['National ID']);
  });

  it('lets a stored rule win over the default behaviour', async () => {
    await setDefaultBehaviour('real');
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'firstName', action: 'deny' });
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'lastName', action: 'synthetic' });
    const relay = contentWritesAll();

    const reply = await fillAll();

    const values = sentValues(relay);
    expect(Object.keys(values)).toEqual(['1:last-name']);
    expect(values['1:last-name']).not.toBe('Lovelace');
    expect(reply.byHand).toContain('First name');
  });

  it('keeps asking on a safe-mode site: nothing is written', async () => {
    await setDefaultBehaviour('real');
    await setHighTrustOrigin(ORIGIN, true);
    const relay = contentWritesAll();

    const reply = await fillAll();

    expect(relay).not.toHaveBeenCalled();
    expect(reply.filled).toEqual([]);
    expect(reply.byHand).toEqual(['First name', 'Last name', 'National ID', 'Favourite colour']);
  });

  it('reports a field the page did not take as failed, and records only what was written', async () => {
    contentWritesAll(() => ['0:first-name']);

    const reply = await fillAll();

    expect(reply.filled).toEqual(['First name']);
    expect(reply.failed).toEqual(['Last name', 'National ID']);
    expect(reply.byHand).not.toContain('Last name');
    const entry = (await readVaultIndex()).privacyLedger[0];
    expect(entry?.disclosedFields).toEqual({ firstName: 'synthetic' });
    expect(entry?.requestedFields).toContain('lastName');
  });

  it('writes nothing to the ledger or the reply that is a value', async () => {
    contentWritesAll();
    const reply = await fillAll();
    expect(JSON.stringify(reply)).not.toContain('Ada');
    expect(JSON.stringify((await readVaultIndex()).privacyLedger)).not.toContain('Ada');
  });

  it.each([
    ['no tab', { frameId: 0, url: `${ORIGIN}/` }],
    ['a subframe', { tab: { id: 7 }, frameId: 3, url: `${ORIGIN}/` }],
    ['another origin', { tab: { id: 7 }, frameId: 0, url: 'https://evil.example/' }],
  ])('refuses a sender with %s', async (_name, other) => {
    const relay = contentWritesAll();
    await expect(handleInPageFillAll(message(), { sender: other as never })).rejects.toThrow(
      'NOT_ALLOWED',
    );
    expect(relay).not.toHaveBeenCalled();
  });

  it('refuses while the vault is locked', async () => {
    const relay = contentWritesAll();
    await clearCachedUnlockKey();
    await expect(handleInPageFillAll(message(), ctx)).rejects.toThrow('VAULT_LOCKED');
    expect(relay).not.toHaveBeenCalled();
  });

  it('is reachable through the router, and rejects a malformed form there', async () => {
    const reply = await new Promise((resolve) =>
      handleRuntimeMessage(
        { type: 'IN_PAGE_FILL_ALL', payload: { origin: ORIGIN, form: { fields: 'x' } } },
        sender,
        resolve,
      ),
    );
    expect(reply).toEqual({ ok: false, error: 'INVALID_MESSAGE' });
  });
});

describe('the form button', () => {
  const form = { left: 100, top: 80, width: 400, height: 300 };

  it('sits above the form, at its left edge', () => {
    expect(formButtonBox(form, 1280)).toEqual({
      left: 100,
      top: 80 - FORM_BUTTON_HEIGHT - GAP,
      width: FORM_BUTTON_WIDTH,
      height: FORM_BUTTON_HEIGHT,
    });
  });

  it('moves to the form top right corner when there is no room above it', () => {
    const box = formButtonBox({ ...form, top: 5 }, 1280);
    expect(box.top).toBe(GAP);
    expect(box.left).toBe(500 - FORM_BUTTON_WIDTH);
  });

  it('stays on screen', () => {
    expect(formButtonBox({ ...form, left: 1200 }, 1280).left).toBe(1280 - FORM_BUTTON_WIDTH);
  });

  it('says what was filled, what failed and what is left by hand', () => {
    expect(
      report({
        filled: ['Email'],
        failed: ['Phone'],
        useIcon: ['First name'],
        byHand: ['National ID'],
        aliasError: 'down',
      }),
    ).toEqual([
      'Filled: Email.',
      'Failed (hidden, covered or no alias): Phone.',
      'No alias: down',
      'Left empty, real data: First name. Use the Identity Firewall toolbar button.',
      'Required, fill by hand: National ID.',
    ]);
    expect(report({ filled: [], failed: [], useIcon: [], byHand: [] })).toEqual([
      'Nothing was filled.',
    ]);
  });
});

describe('identities named by rules', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity('correct horse battery staple');
    await setDefaultBehaviour('persona');
  });

  async function twoIdentities() {
    await createPersona('Shopping', 'US');
    const { personas = [] } = await createPersona('Travel', 'US');
    const [a, b] = personas;
    if (!a || !b) throw new Error('no identity');
    return [a, b] as const;
  }

  const rule = (fieldType: 'firstName' | 'lastName', personaId: string) =>
    setPolicy({ scope: { kind: 'global' }, fieldType, action: 'persona', personaId });

  const pick = (personaId: string, form = FORM) => {
    const picked = message(form);
    return handleInPageFillAll({ ...picked, payload: { ...picked.payload, personaId } }, ctx);
  };

  it("gives every ID field the user's pick, over a rule", async () => {
    const [a, b] = await twoIdentities();
    await rule('firstName', a.id);
    const relay = contentWritesAll();

    expect((await fillAll()).choosePersona).toBe(true);
    await pick(b.id);

    expect(sentValues(relay)).toMatchObject({
      '0:first-name': b.values.firstName,
      '1:last-name': b.values.lastName,
    });
  });

  it('fills nothing until a pick when rules name two identities', async () => {
    const [a, b] = await twoIdentities();
    await setDefaultPersona(a.id);
    await rule('firstName', a.id);
    await rule('lastName', b.id);
    const relay = contentWritesAll();

    expect((await fillAll()).choosePersona).toBe(true);
    expect(relay).not.toHaveBeenCalled();
  });

  it('applies neither identity, nor the default, to a joined field they disagree on', async () => {
    const [a, b] = await twoIdentities();
    await setDefaultPersona(a.id);
    await rule('firstName', a.id);
    await rule('lastName', b.id);
    const relay = contentWritesAll();

    const reply = await handleInPageFillAll(
      message({ ...FORM, fields: [field('name', 'Full name')] }),
      ctx,
    );

    expect(reply.choosePersona).toBe(true);
    expect(relay).not.toHaveBeenCalled();
  });
});
