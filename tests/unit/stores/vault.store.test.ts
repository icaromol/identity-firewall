// @vitest-environment jsdom
//
// The one file in this repo using jsdom -- vault.store.ts is the one file
// that calls navigator.credentials, which needs a document context to even
// exist as a global. jsdom provides no navigator.credentials by default
// (confirmed empirically), so it's defined manually below. Never calls real
// crypto.subtle here -- all crypto happens in background/vault/*, already
// covered under the default `node` environment elsewhere.

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { base64UrlToBytes, bytesToBase64 } from '../../../shared/bytes';
import { UNLOCK_KEY_STORAGE_KEY } from '../../../shared/vaultLock';
import { useVaultStore } from '../../../stores/vault.store';

const mockCreate = vi.fn();
const mockGet = vi.fn();

Object.defineProperty(globalThis.navigator, 'credentials', {
  value: { create: mockCreate, get: mockGet },
  configurable: true,
});

// jsdom doesn't implement URL.createObjectURL/revokeObjectURL by default
// (confirmed empirically) -- shimmed the same way navigator.credentials is
// above, purely so exportBackup's download path has something to call.
const mockCreateObjectURL = vi.fn(() => 'blob:mock-url');
const mockRevokeObjectURL = vi.fn();
Object.defineProperty(globalThis.URL, 'createObjectURL', {
  value: mockCreateObjectURL,
  configurable: true,
});
Object.defineProperty(globalThis.URL, 'revokeObjectURL', {
  value: mockRevokeObjectURL,
  configurable: true,
});

// Uint8Array<ArrayBuffer>, not bare Uint8Array: .buffer needs to type-check
// as ArrayBuffer (not the wider ArrayBufferLike) when handed to
// fixtureCredential -- see background/vault/crypto.ts's header comment for
// the full explanation of this TS 5.7+ BufferSource strictness.
function fixturePrfOutput(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(32));
}

interface FixtureWebAuthnCallArgs {
  publicKey: {
    allowCredentials?: Array<{ id: Uint8Array }>;
    extensions?: { prf?: { eval?: { first?: Uint8Array } } };
  };
}

function firstCallArgs(mockFn: typeof mockCreate | typeof mockGet): FixtureWebAuthnCallArgs {
  const [args] = (mockFn.mock.calls[0] ?? []) as [FixtureWebAuthnCallArgs];
  return args;
}

function fixtureCredential(options: { id?: string; prfResultsFirst?: ArrayBuffer }) {
  return {
    id: options.id ?? 'fixture-credential-id',
    rawId: new ArrayBuffer(16),
    getClientExtensionResults: () => ({
      prf:
        options.prfResultsFirst !== undefined
          ? { enabled: true, results: { first: options.prfResultsFirst } }
          : { enabled: true },
    }),
  };
}

function fixtureBundle() {
  return {
    formatVersion: 2 as const,
    kdf: 'argon2id' as const,
    kdfParams: { t: 2, m: 19456, p: 1 },
    argon2SaltB64: 'c2FsdA',
    ivB64: 'aXY',
    ciphertextB64: 'Y2lwaGVy',
  };
}

describe('useVaultStore', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fakeBrowser.reset();
    setActivePinia(createPinia());
    mockCreate.mockReset();
    mockGet.mockReset();
    mockCreateObjectURL.mockClear();
    mockRevokeObjectURL.mockClear();
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  describe('fetchStatus', () => {
    it('populates state on a successful response', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
        ok: true,
        data: {
          initialized: true,
          locked: false,
          outdated: false,
          passkeyCredentialIds: ['AQID'],
        },
      } as never);

      const store = useVaultStore();
      await store.fetchStatus();

      expect(store.status).toBe('loaded');
      expect(store.initialized).toBe(true);
      expect(store.locked).toBe(false);
      expect(store.passkeyCredentialIds).toEqual(['AQID']);
    });

    it('sets error state on a handler-level failure', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
        ok: false,
        error: 'boom',
      } as never);

      const store = useVaultStore();
      await store.fetchStatus();

      expect(store.status).toBe('error');
      expect(store.error).toBe('boom');
    });

    it('sets error state when the transport itself rejects', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockRejectedValueOnce(
        new Error('Extension context invalidated.'),
      );

      const store = useVaultStore();
      await store.fetchStatus();

      expect(store.status).toBe('error');
      expect(store.error).toBe('Extension context invalidated.');
    });
  });

  describe('addPasskey', () => {
    const PASSPHRASE = 'correct horse battery staple';
    const okAlways = () => {
      const spy = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValue({ ok: true, data: {} } as never);
      spy.mockClear();
      return spy;
    };

    it('checks the passphrase, then sends the PRF output from create()', async () => {
      const prfOutput = fixturePrfOutput();
      mockCreate.mockResolvedValueOnce(fixtureCredential({ prfResultsFirst: prfOutput.buffer }));
      const sendMessage = okAlways();

      const store = useVaultStore();
      await store.addPasskey(PASSPHRASE);

      expect(mockGet).not.toHaveBeenCalled();
      expect(sendMessage.mock.calls.map(([m]) => m)).toEqual([
        { type: 'VERIFY_PASSPHRASE', payload: { passphrase: PASSPHRASE } },
        {
          type: 'ADD_PASSKEY',
          payload: {
            passphrase: PASSPHRASE,
            credentialId: 'fixture-credential-id',
            prfOutputB64: bytesToBase64(prfOutput),
          },
        },
      ]);
      expect(store.passkeyCredentialIds).toEqual(['fixture-credential-id']);
      expect(store.status).toBe('loaded');
    });

    it('falls back to an immediate get() when create() reports enabled but no output (the Attestto footgun)', async () => {
      const prfOutput = fixturePrfOutput();
      mockCreate.mockResolvedValueOnce(fixtureCredential({}));
      mockGet.mockResolvedValueOnce(fixtureCredential({ prfResultsFirst: prfOutput.buffer }));
      okAlways();

      const store = useVaultStore();
      await store.addPasskey(PASSPHRASE);

      expect(mockGet).toHaveBeenCalledTimes(1);
      expect(store.status).toBe('loaded');
    });

    it('never starts the WebAuthn ceremony on a wrong passphrase', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
        ok: false,
        error: 'boom',
      } as never);

      const store = useVaultStore();
      await store.addPasskey('wrong');

      expect(store.status).toBe('error');
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('sends no ADD_PASSKEY when the vault locks during the ceremony', async () => {
      const sendMessage = okAlways();
      await fakeBrowser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: 'key' });
      mockCreate.mockImplementationOnce(async () => {
        await fakeBrowser.storage.session.remove(UNLOCK_KEY_STORAGE_KEY);
        await fakeBrowser.storage.session.set({ [UNLOCK_KEY_STORAGE_KEY]: 'key' });
        return fixtureCredential({ prfResultsFirst: fixturePrfOutput().buffer });
      });

      const store = useVaultStore();
      await store.addPasskey(PASSPHRASE);

      expect(sendMessage.mock.calls.map(([m]) => (m as unknown as { type: string }).type)).toEqual([
        'VERIFY_PASSPHRASE',
      ]);
      expect(store.error).toBe('VAULT_LOCKED');
      expect(store.passkeyCredentialIds).toEqual([]);
    });

    it('sets error state when the user cancels the create() ceremony', async () => {
      mockCreate.mockResolvedValueOnce(null);
      okAlways();

      const store = useVaultStore();
      await store.addPasskey(PASSPHRASE);

      expect(store.status).toBe('error');
      expect(store.passkeyCredentialIds).toEqual([]);
    });

    it('sets error state when neither create() nor the fallback get() yields a PRF output', async () => {
      mockCreate.mockResolvedValueOnce(fixtureCredential({}));
      mockGet.mockResolvedValueOnce(fixtureCredential({}));
      okAlways();

      const store = useVaultStore();
      await store.addPasskey(PASSPHRASE);

      expect(store.status).toBe('error');
    });
  });

  describe('removePasskey', () => {
    it('sends the passphrase with the credential and drops it from the list', async () => {
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: {} } as never);

      const store = useVaultStore();
      store.passkeyCredentialIds = ['AQID', 'BAUG'];
      await store.removePasskey('AQID', 'correct horse battery staple');

      expect(sendMessage).toHaveBeenCalledWith({
        type: 'REMOVE_PASSKEY',
        payload: { passphrase: 'correct horse battery staple', credentialId: 'AQID' },
      });
      expect(store.passkeyCredentialIds).toEqual(['BAUG']);
    });
  });

  describe('setupWithPassphrase', () => {
    it('sends CREATE_ROOT_IDENTITY with the passphrase and makes no WebAuthn call', async () => {
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: {} } as never);

      const store = useVaultStore();
      await store.setupWithPassphrase('correct horse battery staple');

      expect(mockCreate).not.toHaveBeenCalled();
      expect(sendMessage).toHaveBeenCalledWith({
        type: 'CREATE_ROOT_IDENTITY',
        payload: { passphrase: 'correct horse battery staple' },
      });
      expect(store.locked).toBe(false);
    });
  });

  describe('unlockWithPasskey', () => {
    it('builds allowCredentials from the persisted credential ids', async () => {
      const prfOutput = fixturePrfOutput();
      const credentialId = 'CQkJCQ'; // base64url of [9, 9, 9, 9]
      mockGet.mockResolvedValueOnce(fixtureCredential({ prfResultsFirst: prfOutput.buffer }));
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
        ok: true,
        data: {},
      } as never);

      const store = useVaultStore();
      store.passkeyCredentialIds = [credentialId];
      await store.unlockWithPasskey();

      expect(store.status).toBe('loaded');
      expect(store.locked).toBe(false);
      const getCallArgs = firstCallArgs(mockGet);
      expect(getCallArgs.publicKey.allowCredentials?.[0]?.id).toEqual(
        base64UrlToBytes(credentialId),
      );
    });

    it('sets error state and makes no WebAuthn call if no passkey is known', async () => {
      const store = useVaultStore();
      store.passkeyCredentialIds = [];
      await store.unlockWithPasskey();

      expect(store.status).toBe('error');
      expect(mockGet).not.toHaveBeenCalled();
    });

    it('uses the exact same PRF eval input at setup and at every unlock (regression guard)', async () => {
      const prfOutput = fixturePrfOutput();
      mockCreate.mockResolvedValueOnce(fixtureCredential({ prfResultsFirst: prfOutput.buffer }));
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue({
        ok: true,
        data: {},
      } as never);

      const store = useVaultStore();
      await store.addPasskey('correct horse battery staple');
      const evalFirstAtSetup = firstCallArgs(mockCreate).publicKey.extensions?.prf?.eval?.first;

      mockGet.mockResolvedValueOnce(fixtureCredential({ prfResultsFirst: prfOutput.buffer }));
      store.passkeyCredentialIds = ['AQID']; // base64url of [1, 2, 3]
      await store.unlockWithPasskey();
      const evalFirstAtUnlock = firstCallArgs(mockGet).publicKey.extensions?.prf?.eval?.first;

      expect(evalFirstAtUnlock).toEqual(evalFirstAtSetup);
    });
  });

  describe('unlockWithPassphrase', () => {
    it('sends VAULT_UNLOCK with the passphrase', async () => {
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: {} } as never);

      const store = useVaultStore();
      await store.unlockWithPassphrase('correct horse battery staple');

      expect(sendMessage).toHaveBeenCalledWith({
        type: 'VAULT_UNLOCK',
        payload: { unlockMethod: 'passphrase', passphrase: 'correct horse battery staple' },
      });
      expect(store.locked).toBe(false);
    });
  });

  describe('lock', () => {
    it('sends a bare VAULT_LOCK message and sets locked to true', async () => {
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: {} } as never);

      const store = useVaultStore();
      await store.lock();

      expect(sendMessage).toHaveBeenCalledWith({ type: 'VAULT_LOCK' });
      expect(store.locked).toBe(true);
    });
  });

  describe('exportBackup', () => {
    it('sends EXPORT_VAULT_BACKUP and triggers a download of the returned bundle', async () => {
      const bundle = fixtureBundle();
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: bundle } as never);

      const store = useVaultStore();
      await store.exportBackup('backup-passphrase-1234');

      expect(sendMessage).toHaveBeenCalledWith({
        type: 'EXPORT_VAULT_BACKUP',
        payload: { backupPassphrase: 'backup-passphrase-1234' },
      });
      expect(mockCreateObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
      expect(store.status).toBe('loaded');
    });

    it('sets error state on a handler-level failure without attempting a download', async () => {
      vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValueOnce({
        ok: false,
        error: 'VAULT_LOCKED',
      } as never);

      const store = useVaultStore();
      await store.exportBackup('backup-passphrase-1234');

      expect(store.status).toBe('error');
      expect(store.error).toBe('VAULT_LOCKED');
      expect(mockCreateObjectURL).not.toHaveBeenCalled();
    });
  });

  describe('restoreWithPassphrase', () => {
    it('sends RESTORE_VAULT_BACKUP with the parsed bundle and sets the full success state tail', async () => {
      const bundle = fixtureBundle();
      const file = new File([JSON.stringify(bundle)], 'backup.json', {
        type: 'application/json',
      });
      const sendMessage = vi
        .spyOn(fakeBrowser.runtime, 'sendMessage')
        .mockResolvedValueOnce({ ok: true, data: {} } as never);

      const store = useVaultStore();
      await store.restoreWithPassphrase(file, 'backup-passphrase-1234', 'a new passphrase');

      expect(sendMessage).toHaveBeenCalledWith({
        type: 'RESTORE_VAULT_BACKUP',
        payload: {
          bundle,
          backupPassphrase: 'backup-passphrase-1234',
          newPassphrase: 'a new passphrase',
        },
      });
      expect(store.initialized).toBe(true);
      expect(store.locked).toBe(false);
      expect(store.status).toBe('loaded');
    });

    it('sets error state on malformed JSON without sending any message', async () => {
      const file = new File(['not valid json'], 'backup.json', { type: 'application/json' });
      // mockClear(): this spy's call history accumulates across every test
      // in this file (vi.spyOn returns the same underlying mock on repeated
      // calls against the same method), so a "never called" assertion needs
      // its own clean slate rather than the file's whole history.
      const sendMessage = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
      sendMessage.mockClear();

      const store = useVaultStore();
      await store.restoreWithPassphrase(file, 'backup-passphrase-1234', 'a new passphrase');

      expect(store.status).toBe('error');
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('refuses a backup of the earlier format as incompatible without sending any message', async () => {
      const sendMessage = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
      const store = useVaultStore();
      const file = new File(
        [JSON.stringify({ ...fixtureBundle(), formatVersion: 1 })],
        'backup.json',
      );

      await store.restoreWithPassphrase(file, 'backup passphrase', 'a new passphrase');

      expect(store.error).toBe(
        'That backup was made by an earlier version of FormMask and is not compatible with this one.',
      );
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('sets error state on a file that parses as JSON but fails schema validation', async () => {
      const file = new File([JSON.stringify({ not: 'a backup' })], 'backup.json', {
        type: 'application/json',
      });
      const sendMessage = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
      sendMessage.mockClear();

      const store = useVaultStore();
      await store.restoreWithPassphrase(file, 'backup-passphrase-1234', 'a new passphrase');

      expect(store.status).toBe('error');
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });
});
