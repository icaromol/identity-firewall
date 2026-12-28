import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { handleFormSubmitted } from '../../background/formDetection/handler';
import { handleFieldsSubmitted } from '../../background/policy/submissions';
import { handleRuntimeMessage } from '../../background/router/dispatch';
import { ConsentRequiredError } from '../../background/settings/consent';
import { handleSetAppSettings } from '../../background/settings/handler';
import { getAppSettings } from '../../background/settings/storage';
import {
  handleCreateRootIdentity,
  handleRestoreVaultBackup,
  handleVaultStatus,
} from '../../background/vault/handler';
import type { MessageResponse } from '../../shared/messages';
import { DEFAULT_APP_SETTINGS } from '../../shared/settings';
import { useAppSettingsStore } from '../../stores/appSettings.store';

const create = {
  type: 'CREATE_ROOT_IDENTITY' as const,
  payload: { passphrase: 'correct horse battery staple' },
};

const EXTENSION = 'chrome-extension://self/';
const PAGE = { url: `${EXTENSION}popup.html` };

const acceptMessage = {
  type: 'SET_APP_SETTINGS' as const,
  payload: { consentAccepted: true },
};

const accept = () => handleSetAppSettings(acceptMessage, { sender: PAGE });

function send(message: unknown, sender: object): Promise<MessageResponse> {
  return new Promise((resolve) => {
    handleRuntimeMessage(message, sender as never, resolve);
  });
}

const stored = async () => ({
  session: await fakeBrowser.storage.session.get(null),
  local: await fakeBrowser.storage.local.get(null),
});

const loginField = { id: null, required: true };

describe('first-run consent', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
    vi.spyOn(fakeBrowser.runtime, 'getURL').mockReturnValue(EXTENSION);
    setActivePinia(createPinia());
  });

  it('starts not accepted', () => {
    expect(DEFAULT_APP_SETTINGS.consentAccepted).toBe(false);
  });

  it('refuses to create a vault before the statement is accepted', async () => {
    await expect(handleCreateRootIdentity(create)).rejects.toBeInstanceOf(ConsentRequiredError);

    expect(
      await handleVaultStatus({ type: 'VAULT_STATUS' }).then((status) => status.initialized),
    ).toBe(false);
  });

  it('refuses to restore a backup before the statement is accepted', async () => {
    await expect(
      handleRestoreVaultBackup({
        type: 'RESTORE_VAULT_BACKUP',
        payload: {
          bundle: {} as never,
          backupPassphrase: 'backup passphrase',
          newPassphrase: 'correct horse battery staple',
        },
      }),
    ).rejects.toBeInstanceOf(ConsentRequiredError);
  });

  it('creates the vault once the statement is accepted', async () => {
    await accept();

    await handleCreateRootIdentity(create);

    expect((await handleVaultStatus({ type: 'VAULT_STATUS' })).initialized).toBe(true);
  });

  it('keeps no submitted login before the statement is accepted', async () => {
    const result = await handleFormSubmitted(
      {
        type: 'FORM_SUBMITTED',
        payload: {
          origin: 'https://example.com',
          formIndex: 0,
          fields: [
            {
              ...loginField,
              tagName: 'input',
              type: 'email',
              name: 'email',
              autocomplete: 'username',
              value: 'alice@example.com',
            },
            {
              ...loginField,
              tagName: 'input',
              type: 'password',
              name: 'password',
              autocomplete: 'current-password',
              value: 'hunter2',
            },
          ],
        },
      },
      { sender: {} },
    );

    expect(result).toEqual({ captured: false });
    expect(await stored()).toEqual({ session: {}, local: {} });
  });

  it('keeps no record of submitted fields before the statement is accepted', async () => {
    const result = await handleFieldsSubmitted({
      type: 'FIELDS_SUBMITTED',
      payload: {
        origin: 'https://example.com',
        fields: [{ label: 'Mail', filledByExtension: false, dataType: 'email' }],
      },
    });

    expect(result).toEqual({ recorded: false });
    expect(await stored()).toEqual({ session: {}, local: {} });
  });

  it('shows, fills and records nothing from the page buttons before the accept', async () => {
    const relay = vi.spyOn(fakeBrowser.tabs, 'sendMessage');
    const origin = 'https://example.com';
    const content = { tab: { id: 7 }, frameId: 0, url: `${origin}/signup` };
    const form = {
      formIndex: 0,
      action: null,
      method: null,
      fields: [
        { ...loginField, tagName: 'input', type: 'email', name: 'email', autocomplete: null },
      ],
    };

    expect(
      await send({ type: 'GET_IN_PAGE_FIELDS', payload: { origin, forms: [form] } }, content),
    ).toEqual({ ok: true, data: { vault: 'missing', fields: [], personas: [] } });
    const fill = { origin, form, key: '0:email', data: 'email', choice: 'synthetic' };
    expect(await send({ type: 'IN_PAGE_FILL', payload: fill }, content)).toMatchObject({
      ok: false,
    });
    expect(
      await send({ type: 'IN_PAGE_FILL_ALL', payload: { origin, form } }, content),
    ).toMatchObject({ ok: false });
    expect(relay).not.toHaveBeenCalled();
    expect(await stored()).toEqual({ session: {}, local: {} });
  });

  it('refuses an accept that does not come from an extension page', async () => {
    const web = { url: 'https://evil.example/', tab: { id: 1 } };

    expect(await send(acceptMessage, web)).toEqual({ ok: false, error: 'NOT_ALLOWED' });
    expect((await getAppSettings()).consentAccepted).toBe(false);
    expect(await send(create, web)).toEqual({ ok: false, error: 'CONSENT_REQUIRED' });
  });

  it('takes the accept from an extension page', async () => {
    expect(await send(acceptMessage, PAGE)).toMatchObject({ ok: true });
    expect((await getAppSettings()).consentAccepted).toBe(true);
  });

  it('records the accept through the settings store', async () => {
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockImplementation((async () => ({
      ok: true,
      data: { ...DEFAULT_APP_SETTINGS, consentAccepted: true },
    })) as never);
    const store = useAppSettingsStore();

    await store.saveAppSettings({ consentAccepted: true });

    expect(send).toHaveBeenCalledWith({
      type: 'SET_APP_SETTINGS',
      payload: { consentAccepted: true },
    });
    expect(store.data.consentAccepted).toBe(true);
  });
});
