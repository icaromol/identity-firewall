import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { recordDisclosure } from '../../background/policy/ledger';
import { deleteRecords } from '../../background/policy/submissions';
import { mergeVaults, type VaultSnapshot } from '../../background/vault/merge';
import { createRootIdentity } from '../../background/vault/setup';
import { readVaultIndex } from '../../background/vault/storage';

const A = 'https://a.example';
const B = 'https://b.example';

const snapshot = (index: Partial<VaultSnapshot['index']>): VaultSnapshot => ({
  index: {
    schemaVersion: 1,
    rootIdentity: { rootSecretB64: 'AAAA', createdAt: 0 },
    serviceIdentities: {},
    aliasProviderConfig: { provider: 'none' },
    policies: [],
    defaultBehaviour: 'aliasAndFake',
    privacyLedger: [],
    submissionHistory: [],
    highTrustOrigins: [],
    ...index,
  },
  personalData: {},
  sitePayloads: {},
  conflicts: [],
  fixedAppSaltB64: 'salt',
});

describe('delete all records and the list of sites given a fake e-mail', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await createRootIdentity('correct horse battery staple');
    for (const origin of [A, B]) {
      await recordDisclosure(origin, ['email'], { email: 'synthetic' }, []);
    }
  });

  it('empties the list when all records are deleted', async () => {
    await deleteRecords(null);

    expect((await readVaultIndex()).syntheticSites).toEqual([]);
  });

  it('keeps the list when the records of one site are deleted', async () => {
    await deleteRecords(A);

    expect((await readVaultIndex()).syntheticSites).toEqual([A, B]);
  });

  it('does not bring the list back from an older backup', async () => {
    const older = snapshot({
      syntheticSites: [A, B],
      privacyLedger: [
        {
          origin: A,
          at: 1,
          requestedFields: ['email'],
          disclosedFields: { email: 'synthetic' },
          deniedFields: [],
          authorizationMethod: null,
        },
      ],
    });
    await deleteRecords(null);
    const local = await readVaultIndex();

    const merged = mergeVaults(snapshot(local), older);

    expect(merged.index.syntheticSites).toEqual([]);
    expect(merged.index.privacyLedger).toEqual([]);
  });

  it('still takes the list of a backup made after the deletion', async () => {
    await deleteRecords(null);
    const wiped = await readVaultIndex();
    const newer = snapshot({ ...wiped, syntheticSites: [B] });

    const merged = mergeVaults(snapshot(wiped), newer);

    expect(merged.index.syntheticSites).toEqual([B]);
  });
});
