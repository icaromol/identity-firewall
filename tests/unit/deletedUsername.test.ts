// The username of a deleted login is kept only as a keyed code (ADR-024).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { VaultBackupBundle } from '../../shared/messages';
import { normalizeOrigin } from '../../shared/origin';

const PASS = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';
const SITE = normalizeOrigin('https://shop.example');
const USER = 'alice@mail.example';

async function load() {
  vi.resetModules();
  return {
    ...(await import('../../background/vault/setup')),
    ...(await import('../../background/vault/export')),
    ...(await import('../../background/vault/importBackup')),
    ...(await import('../../background/vault/snapshot')),
    ...(await import('../../background/vault/storage')),
    ...(await import('../../background/vault/credentials/storage')),
  };
}

let vault: Awaited<ReturnType<typeof load>>;

async function newVault() {
  fakeBrowser.reset();
  vault = await load();
  await vault.createRootIdentity(PASS);
}

/** The whole browser storage, to switch between devices. */
async function dump() {
  return {
    local: await fakeBrowser.storage.local.get(null),
    session: await fakeBrowser.storage.session.get(null),
  };
}

async function swap(device: Awaited<ReturnType<typeof dump>>) {
  fakeBrowser.reset();
  await fakeBrowser.storage.local.set(device.local);
  await fakeBrowser.storage.session.set(device.session);
  vault = await load();
}

const save = (password: string, username = USER) =>
  vault.saveCredential(SITE, { kind: 'password', username, password });
const remove = () => vault.deleteCredential(SITE, 'password', USER);
const users = async () =>
  (await vault.getCredentials(SITE)).map((c) => (c.kind === 'password' ? c.username : null));
const exportFile = () => vault.exportVaultBackup(FILE_PASS);
const importFile = (file: VaultBackupBundle) => vault.importBackup(file, FILE_PASS);
const opened = async (file: VaultBackupBundle) =>
  JSON.stringify(await vault.openBackup(file, FILE_PASS));
const marks = async () => {
  const { index } = await vault.readSnapshot();
  return JSON.stringify([index.stamps, index.dismissed]);
};

/** A vault of its own (other root) that holds the login, and a file of it. */
async function holder() {
  await newVault();
  await save('old');
  return { file: await exportFile(), device: await dump() };
}

describe('the username of a deleted login', () => {
  beforeEach(newVault);

  it('is in no stamp, no dismissed version and no backup file', async () => {
    await save('old');
    await save('new');
    await remove();

    expect(await marks()).not.toContain(USER);
    expect(await opened(await exportFile())).not.toContain(USER);
  });

  it('still removes the login on a copy of the same vault', async () => {
    await save('old');
    const copy = await dump();
    await remove();
    const deletion = await exportFile();

    await swap(copy);
    await importFile(deletion);

    expect(await users()).toEqual([]);
    expect(await marks()).not.toContain(USER);
  });

  it('still removes the login on a vault created separately, and keeps it removed', async () => {
    const a = await holder();
    await newVault();
    await importFile(a.file);
    await remove();
    const deletion = await exportFile();
    const b = await dump();

    await swap(a.device);
    await importFile(deletion);
    expect(await users()).toEqual([]);

    await swap(b);
    await importFile(a.file);
    expect(await users()).toEqual([]);
    expect(await vault.listDivergences()).toEqual([]);
  });

  it('is recognised by a third vault that never held the login', async () => {
    const a = await holder();
    await newVault();
    await importFile(a.file);
    await remove();
    const deletion = await exportFile();

    await newVault();
    await importFile(deletion);
    const relayed = await exportFile();
    expect(await opened(relayed)).not.toContain(USER);
    await importFile(a.file);
    expect(await users()).toEqual([]);

    // And through the third vault's own file, back to the first one.
    await swap(a.device);
    await importFile(relayed);
    expect(await users()).toEqual([]);
  });

  it('can be saved again after a deletion heard from another vault', async () => {
    await newVault();
    await save('gone');
    await remove();
    const deletion = await exportFile();

    await newVault();
    await importFile(deletion);
    await save('again');
    await importFile(deletion);

    expect(await users()).toEqual([USER]);
  });

  it('keeps a replaced password of another vault from coming back', async () => {
    const a = await holder();
    await newVault();
    await importFile(a.file);
    await save('newer');
    const newer = await exportFile();

    await swap(a.device);
    await importFile(newer);
    await importFile(a.file);

    expect(await vault.listDivergences()).toEqual([]);
    expect((await vault.getCredentials(SITE))[0]).toMatchObject({ password: 'newer' });
  });
});
