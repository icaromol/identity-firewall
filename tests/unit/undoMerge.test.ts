// Undoing the last merge or resolution restores the vault as it was just before (ADR-028).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { VaultBackupBundle } from '../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../shared/origin';

const PASS = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';
const MINE = normalizeOrigin('https://mine.example');
const THEIRS = normalizeOrigin('https://theirs.example');
const LATER = normalizeOrigin('https://later.example');

async function load() {
  vi.resetModules();
  return {
    ...(await import('../../background/vault/setup')),
    ...(await import('../../background/vault/export')),
    ...(await import('../../background/vault/importBackup')),
    ...(await import('../../background/vault/snapshot')),
    ...(await import('../../background/vault/storage')),
    ...(await import('../../background/vault/credentials/storage')),
    ...(await import('../../background/vault/personalData/storage')),
    ...(await import('../../background/policy/ledger')),
    ...(await import('../../background/policy/submissions')),
  };
}

let vault: Awaited<ReturnType<typeof load>>;

async function newVault() {
  fakeBrowser.reset();
  vault = await load();
  await vault.createRootIdentity(PASS);
}

const password = (value: string) =>
  ({ kind: 'password', username: 'me', password: value }) as const;
const save = (origin: CanonicalOrigin, value: string) =>
  vault.saveCredential(origin, password(value));
const logins = async (origin: CanonicalOrigin) =>
  (await vault.getCredentials(origin)).map((c) => (c.kind === 'password' ? c.password : ''));

const importFile = (file: VaultBackupBundle) => vault.importBackup(file, FILE_PASS);
const storageKeys = async () => Object.keys(await fakeBrowser.storage.local.get(null)).sort();

async function contents() {
  const { index, personalData, sitePayloads, conflicts } = await vault.readSnapshot();
  return { index, personalData, sitePayloads, conflicts };
}

/** A file from another vault holding THEIRS, and a different password for MINE. */
async function otherVaultFile(): Promise<VaultBackupBundle> {
  await newVault();
  await save(THEIRS, 'their-password');
  await save(MINE, 'their-password-for-mine');
  await vault.setPersonalData({ phone: '+55 11 1111-1111' });
  return vault.exportVaultBackup(FILE_PASS);
}

async function thisDevice() {
  await newVault();
  await save(MINE, 'my-password');
  await vault.setPersonalData({ city: 'Lisbon' });
}

describe('undo last merge', () => {
  beforeEach(() => newVault());

  it('has nothing to undo before any merge, and refuses', async () => {
    expect(await vault.hasUndoState()).toBe(false);
    await expect(vault.undoLastMerge()).rejects.toThrow('no merge to undo');
  });

  it('restores the vault as it was before an import, with no leftover site data', async () => {
    const file = await otherVaultFile();
    await thisDevice();
    const before = await contents();
    const keysBefore = await storageKeys();

    await importFile(file);
    expect(await logins(THEIRS)).toEqual(['their-password']);
    expect(await vault.hasUndoState()).toBe(true);

    await vault.undoLastMerge();

    expect(await contents()).toEqual(before);
    expect(await logins(THEIRS)).toEqual([]);
    expect(await logins(MINE)).toEqual(['my-password']);
    expect(await vault.hasUndoState()).toBe(false);
    expect(await storageKeys()).toEqual(keysBefore);
  });

  it('keeps only the latest state: a second import replaces the first', async () => {
    const file = await otherVaultFile();
    await thisDevice();

    await importFile(file);
    await save(LATER, 'later-password');
    const afterFirst = await contents();
    await importFile(file);
    await vault.undoLastMerge();

    expect(await contents()).toEqual(afterFirst);
    expect(await vault.hasUndoState()).toBe(false);
  });

  it('undoes a resolution', async () => {
    const file = await otherVaultFile();
    await thisDevice();
    await importFile(file);
    const [difference] = await vault.listDivergences();
    expect(difference).toBeDefined();
    const withDifference = await contents();

    await vault.resolveDivergences([difference?.id as string], 'other');
    expect(await logins(MINE)).toEqual(['their-password-for-mine']);
    expect(await vault.listDivergences()).toEqual([]);

    await vault.undoLastMerge();

    expect(await contents()).toEqual(withDifference);
    expect(await logins(MINE)).toEqual(['my-password']);
    expect((await vault.listDivergences()).length).toBe(1);
  });

  it('loses what was changed after the merge', async () => {
    const file = await otherVaultFile();
    await thisDevice();
    await importFile(file);
    await save(LATER, 'later-password');
    await vault.setPersonalData({ city: 'Porto' });

    await vault.undoLastMerge();

    expect(await logins(LATER)).toEqual([]);
    expect((await vault.getPersonalData()).city).toBe('Lisbon');
  });

  it('does not keep a password readable in storage', async () => {
    const file = await otherVaultFile();
    await thisDevice();

    await importFile(file);

    expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain('my-password');
  });

  describe('is discarded by removing data', () => {
    beforeEach(async () => {
      const file = await otherVaultFile();
      await thisDevice();
      await importFile(file);
      expect(await vault.hasUndoState()).toBe(true);
    });

    it('deleting all records', async () => {
      await vault.deleteRecords(null);
      expect(await vault.hasUndoState()).toBe(false);
    });

    it('deleting the records of one site', async () => {
      await vault.deleteRecords(MINE);
      expect(await vault.hasUndoState()).toBe(false);
    });

    it('deleting a login', async () => {
      await vault.deleteCredential(MINE, 'password', 'me');
      expect(await vault.hasUndoState()).toBe(false);
    });

    it('clearing a personal data field', async () => {
      await vault.setPersonalData({ city: '' });
      expect(await vault.hasUndoState()).toBe(false);
    });

    it('deleting a custom field', async () => {
      const { customFields } = await vault.saveCustomField({ label: 'Badge', value: '1' });
      await vault.deleteCustomField(customFields?.[0]?.id as string);
      expect(await vault.hasUndoState()).toBe(false);
    });

    it('but not by changing a value', async () => {
      await vault.setPersonalData({ city: 'Porto' });
      expect(await vault.hasUndoState()).toBe(true);
    });
  });
});
