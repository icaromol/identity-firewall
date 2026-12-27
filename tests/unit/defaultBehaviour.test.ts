import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleGetPendingRequest } from '../../background/firewall/handler';
import { handleFormDetected } from '../../background/formDetection/handler';
import { defaultAction } from '../../background/policy/defaultBehaviour';
import { handleGetPolicies, handleSetDefaultBehaviour } from '../../background/policy/handler';
import { setHighTrustOrigin, setPolicy } from '../../background/policy/storage';
import { exportVaultBackup, openBackup } from '../../background/vault/export';
import { setPersonalData } from '../../background/vault/personalData/storage';
import { createRootIdentity } from '../../background/vault/setup';
import { readVaultIndex } from '../../background/vault/storage';
import { getFieldKey } from '../../shared/fieldKey';
import type { ClassifiedForm, FormDetectedMessage } from '../../shared/messages';
import type { DefaultBehaviour, PolicyRule, ResponseType } from '../../shared/vault-schema';
import { useFirewallStore } from '../../stores/firewall.store';

const PASSPHRASE = 'correct horse battery staple';
const ORIGIN = 'https://shop.example';
const noTabCtx = { sender: {} } as Parameters<typeof handleFormDetected>[1];
const extensionPageCtx = {
  sender: { url: `chrome-extension://${fakeBrowser.runtime.id}/options.html` },
} as Parameters<typeof handleSetDefaultBehaviour>[1];

async function detectForm(origin: string) {
  const message: FormDetectedMessage = {
    type: 'FORM_DETECTED',
    payload: {
      origin,
      url: `${origin}/signup`,
      detectedAt: 1000,
      forms: [
        {
          formIndex: 0,
          action: null,
          method: null,
          fields: [
            {
              tagName: 'input',
              type: 'email',
              name: 'email',
              id: null,
              required: true,
              autocomplete: null,
            },
            {
              tagName: 'input',
              type: 'text',
              name: 'first_name',
              id: null,
              required: true,
              autocomplete: 'given-name',
            },
            {
              tagName: 'input',
              type: 'text',
              name: 'cpf',
              id: null,
              required: true,
              autocomplete: null,
            },
          ],
        },
      ],
    },
  };
  await handleFormDetected(message, noTabCtx);
}

async function behave(behaviour: DefaultBehaviour) {
  await handleSetDefaultBehaviour(
    { type: 'SET_DEFAULT_BEHAVIOUR', payload: { defaultBehaviour: behaviour } },
    extensionPageCtx,
  );
}

async function pending(origin = ORIGIN) {
  return handleGetPendingRequest({ type: 'GET_PENDING_REQUEST', payload: { origin } });
}

const all: ResponseType[] = ['real', 'synthetic', 'deny', 'alias'];

// Optional fields; tests/unit/requiredFields.test.ts covers required ones.
describe('defaultAction', () => {
  const email = { fieldType: 'email', apparentlyRequired: false } as const;
  const name = { fieldType: 'firstName', apparentlyRequired: false } as const;
  const id = { fieldType: 'nationalId', apparentlyRequired: false } as const;

  it('Alias and fake: an alias for e-mail, a fake value for everything else', () => {
    expect(defaultAction('aliasAndFake', ORIGIN, email, [], false, all)).toBe('alias');
    expect(defaultAction('aliasAndFake', ORIGIN, name, [], false, all)).toBe('synthetic');
  });

  it('Real, Ask and Deny map to themselves', () => {
    expect(defaultAction('real', ORIGIN, name, [], false, all)).toBe('real');
    expect(defaultAction('ask', ORIGIN, name, [], false, all)).toBe('ask');
    expect(defaultAction('deny', ORIGIN, name, [], false, all)).toBe('deny');
  });

  it('Real falls back to Deny when there is nothing real to disclose', () => {
    expect(defaultAction('real', ORIGIN, name, [], false, ['synthetic', 'deny'])).toBe('deny');
  });

  it('starts a national ID on a fake value, and never preselects its real one', () => {
    expect(defaultAction('aliasAndFake', ORIGIN, id, [], false, all)).toBe('synthetic');
    expect(defaultAction('real', ORIGIN, id, [], false, all)).toBeNull();
    expect(defaultAction('ask', ORIGIN, id, [], false, all)).toBe('ask');
    expect(defaultAction('deny', ORIGIN, id, [], false, all)).toBe('deny');
  });

  it('never preselects anything on a safe-mode site', () => {
    expect(defaultAction('real', ORIGIN, name, [], true, all)).toBeNull();
  });

  it('leaves a field with a stored rule to the rule', () => {
    const global: PolicyRule = { scope: { kind: 'global' }, fieldType: 'firstName', action: 'ask' };
    const own: PolicyRule = {
      scope: { kind: 'origin', origin: ORIGIN },
      fieldType: 'firstName',
      action: 'ask',
    };
    const other: PolicyRule = {
      scope: { kind: 'origin', origin: 'https://other.example' },
      fieldType: 'firstName',
      action: 'ask',
    };
    expect(defaultAction('real', ORIGIN, name, [global], false, all)).toBeNull();
    expect(defaultAction('real', ORIGIN, name, [own], false, all)).toBeNull();
    expect(defaultAction('real', ORIGIN, name, [other], false, all)).toBe('real');
  });
});

describe('the stored default behaviour', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
  });

  it('starts as Alias and fake', async () => {
    expect((await readVaultIndex()).defaultBehaviour).toBe('aliasAndFake');
    expect((await handleGetPolicies({ type: 'GET_POLICIES' })).defaultBehaviour).toBe(
      'aliasAndFake',
    );
  });

  it('is saved in the vault and carried by a backup', async () => {
    await behave('deny');
    expect((await readVaultIndex()).defaultBehaviour).toBe('deny');
    const opened = await openBackup(
      await exportVaultBackup('backup passphrase'),
      'backup passphrase',
    );
    expect(opened.index.defaultBehaviour).toBe('deny');
  });

  it('only changes from an extension page', async () => {
    await expect(
      handleSetDefaultBehaviour(
        { type: 'SET_DEFAULT_BEHAVIOUR', payload: { defaultBehaviour: 'real' } },
        { sender: { url: 'https://evil.example/' } } as Parameters<
          typeof handleSetDefaultBehaviour
        >[1],
      ),
    ).rejects.toThrow();
    expect((await readVaultIndex()).defaultBehaviour).toBe('aliasAndFake');
  });
});

describe('what the popup is told to preselect', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity(PASSPHRASE);
    await setPersonalData({ firstName: 'Ada', email: 'ada@example.com', nationalId: '123' });
    await detectForm(ORIGIN);
  });

  it('defaults to an alias for e-mail and a fake value for the rest, national ID included', async () => {
    const { defaultActions, resolvedActions } = await pending();
    expect(defaultActions).toEqual({
      '0:0:email': 'alias',
      '0:1:first_name': 'synthetic',
      '0:2:cpf': 'synthetic',
    });
    expect(resolvedActions['0:2:cpf']).toBe('ask');
  });

  it('follows the saved setting, but never starts a required field on Deny', async () => {
    await behave('real');
    expect((await pending()).defaultActions).toEqual({
      '0:0:email': 'real',
      '0:1:first_name': 'real',
      '0:2:cpf': 'ask',
    });
    await behave('ask');
    expect((await pending()).defaultActions).toEqual({
      '0:0:email': 'ask',
      '0:1:first_name': 'ask',
      '0:2:cpf': 'ask',
    });
    await behave('deny');
    expect((await pending()).defaultActions).toEqual({
      '0:0:email': 'alias',
      '0:1:first_name': 'synthetic',
      '0:2:cpf': 'synthetic',
    });
  });

  it('lets a stored rule win', async () => {
    await setPolicy({ scope: { kind: 'global' }, fieldType: 'firstName', action: 'deny' });
    await setPolicy({
      scope: { kind: 'origin', origin: ORIGIN },
      fieldType: 'email',
      action: 'ask',
    });
    const { defaultActions, resolvedActions } = await pending();
    expect(defaultActions).toEqual({ '0:0:email': 'ask', '0:2:cpf': 'synthetic' });
    expect(resolvedActions['0:1:first_name']).toBe('deny');
  });

  it('preselects nothing on a safe-mode site: required fields ask', async () => {
    await setHighTrustOrigin(ORIGIN, true);
    expect((await pending()).defaultActions).toEqual({
      '0:0:email': 'ask',
      '0:1:first_name': 'ask',
      '0:2:cpf': 'ask',
    });
  });
});

describe('the popup store', () => {
  const form: ClassifiedForm = {
    formIndex: 0,
    action: null,
    method: null,
    fields: [
      {
        tagName: 'input',
        type: 'text',
        name: 'first_name',
        id: null,
        required: true,
        autocomplete: null,
        fieldType: 'firstName',
        sensitivity: 'sensitive',
        apparentlyRequired: true,
      },
    ],
  };
  const key = getFieldKey({ name: 'first_name', id: null }, 0);

  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function load(defaultActions: Record<string, string>, availableResponses: ResponseType[]) {
    const store = useFirewallStore();
    store.applyPendingRequestData({
      forms: [form],
      autoFilled: [],
      availableResponses: { '0:0:first_name': availableResponses },
      availableCustomResponses: {},
      resolvedActions: { '0:0:first_name': 'ask' },
      defaultActions: Object.fromEntries(
        Object.values(defaultActions).map((action) => ['0:0:first_name', action]),
      ),
      isHighTrustOrigin: false,
      aliasReady: false,
    } as never);
    return store;
  }

  it('preselects the default, which the user can still change', () => {
    const store = load({ firstName: 'synthetic' }, ['real', 'synthetic', 'deny']);
    expect(store.getDecision(0, key)).toBe('synthetic');
    store.setDecision(0, key, 'real');
    expect(store.getDecision(0, key)).toBe('real');
  });

  it('leaves the picker blank for Ask', () => {
    expect(load({ firstName: 'ask' }, ['real', 'synthetic', 'deny']).getDecision(0, key)).toBe(
      undefined,
    );
  });

  it('keeps Deny when nothing is preselected', () => {
    expect(load({}, ['real', 'synthetic', 'deny']).getDecision(0, key)).toBe('deny');
  });

  it('keeps Deny when the preselected response is not offered', () => {
    expect(load({ firstName: 'real' }, ['synthetic', 'deny']).getDecision(0, key)).toBe('deny');
  });
});
