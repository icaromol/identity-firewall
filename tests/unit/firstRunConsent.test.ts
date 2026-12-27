import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ConsentRequiredError } from '../../background/settings/consent';
import { handleSetAppSettings } from '../../background/settings/handler';
import {
  handleCreateRootIdentity,
  handleRestoreVaultBackup,
  handleVaultStatus,
} from '../../background/vault/handler';
import { DEFAULT_APP_SETTINGS } from '../../shared/settings';
import { useAppSettingsStore } from '../../stores/appSettings.store';

const create = {
  type: 'CREATE_ROOT_IDENTITY' as const,
  payload: { passphrase: 'correct horse battery staple' },
};

const accept = () =>
  handleSetAppSettings({ type: 'SET_APP_SETTINGS', payload: { consentAccepted: true } });

describe('first-run consent', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    fakeBrowser.reset();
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
