import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { randomBytes } from '../../../../background/vault/crypto';
import { createRootIdentity, persistNewVault } from '../../../../background/vault/setup';
import {
  getCachedUnlockKey,
  getKeyring,
  readPersonalDataBlob,
  readVaultIndex,
  VaultAlreadyInitializedError,
} from '../../../../background/vault/storage';
import { bytesToBase64 } from '../../../../shared/bytes';
import type { VaultIndex } from '../../../../shared/vault-schema';

const PASSPHRASE = 'correct horse battery staple';

describe('createRootIdentity', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('creates an unlocked vault whose keyring holds only the passphrase', async () => {
    await createRootIdentity(PASSPHRASE);

    expect(await getCachedUnlockKey()).not.toBeNull();
    expect((await getKeyring()).passkeys).toEqual([]);

    const index = await readVaultIndex();
    expect(index.schemaVersion).toBe(1);
    expect(index.rootIdentity.rootSecretB64).toEqual(expect.any(String));
    expect(await readPersonalDataBlob()).toEqual({});
  });

  it('throws VaultAlreadyInitializedError on a second call and leaves the first vault untouched', async () => {
    await createRootIdentity(PASSPHRASE);
    const keyringBefore = await getKeyring();

    await expect(createRootIdentity('another passphrase')).rejects.toThrow(
      VaultAlreadyInitializedError,
    );

    expect(await getKeyring()).toEqual(keyringBefore);
    expect(await getCachedUnlockKey()).not.toBeNull();
  });
});

describe('persistNewVault', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('persists a caller-provided VaultIndex (standing in for a future restored backup)', async () => {
    const providedIndex: VaultIndex = {
      schemaVersion: 1,
      rootIdentity: { rootSecretB64: bytesToBase64(randomBytes(32)), createdAt: 12345 },
      serviceIdentities: {},
      aliasProviderConfig: { provider: 'none' },
      policies: [],
      defaultBehaviour: 'aliasAndFake',
      privacyLedger: [],
      submissionHistory: [],
      highTrustOrigins: [],
    };

    await persistNewVault(providedIndex, PASSPHRASE);

    const index = await readVaultIndex();
    expect(index).toEqual(providedIndex);
    // persistNewVault always initializes an EMPTY personal-data blob --
    // restoring REAL personal data from a backup is Step 7's job, not this
    // function's (see this file's own header comment for why).
    expect(await readPersonalDataBlob()).toEqual({});
  });
});
