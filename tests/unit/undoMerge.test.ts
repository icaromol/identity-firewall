// Undoing the last merge or resolution restores the vault as it was just before (ADR-028).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { codeKeyOf, itemKey } from '../../background/vault/stamps';
import type { VaultBackupBundle } from '../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../shared/origin';
import { PERSONAL_DATA_FIELD_LABELS } from '../../shared/vault-schema';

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
    ...(await import('../../background/alias/storage')),
    ...(await import('../../background/alias/handler')),
    ...(await import('../../background/policy/storage')),
    ...(await import('../../background/vault/handler')),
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
const undoAction = () => vault.handleGetUndoAction({ type: 'GET_UNDO_ACTION' }, extensionPage());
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
    await newVault();
    await save(LATER, 'another-password');
    const second = await vault.exportVaultBackup(FILE_PASS);
    await thisDevice();

    await importFile(file);
    await save(LATER, 'later-password');
    const afterFirst = await contents();
    await importFile(second);
    await vault.undoLastMerge();

    expect(await contents()).toEqual(afterFirst);
    expect(await vault.hasUndoState()).toBe(false);
  });

  it('keeps the state before it when an import changes nothing', async () => {
    const file = await otherVaultFile();
    await thisDevice();
    const before = await contents();
    await importFile(file);
    const action = await undoAction();

    await importFile(file);

    expect(await undoAction()).toEqual(action);
    await vault.undoLastMerge();
    expect(await contents()).toEqual(before);
  });

  it('has nothing to undo after importing what it already holds', async () => {
    await thisDevice();
    await importFile(await vault.exportVaultBackup(FILE_PASS));

    expect(await vault.hasUndoState()).toBe(false);
  });

  it('says which action undo would revert', async () => {
    const file = await otherVaultFile();
    await thisDevice();
    expect(await undoAction()).toBeNull();

    await importFile(file);
    expect((await undoAction())?.label).toMatch(/^Import of a backup file: .*Login for /);

    const ids = (await vault.listDivergences()).map((d) => d.id);
    await vault.resolveDivergences(ids, 'local');
    expect((await undoAction())?.label).toBe(`Kept this device's value: Login for ${MINE} (me)`);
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

    // The restored password and the difference it brings back get a new name, so
    // that a device which rejected the old ones cannot drop either without asking.
    // Nothing else moves.
    const { index } = await vault.readSnapshot();
    const key = itemKey.login(codeKeyOf(index), MINE, 'password', 'me');
    const restored = await contents();
    const id = restored.index.stamps?.[key]?.id;
    expect(id).not.toBe(withDifference.index.stamps?.[key]?.id);
    expect(restored).toEqual({
      ...withDifference,
      conflicts: withDifference.conflicts.map((conflict) => ({
        ...conflict,
        versions: [expect.any(String), ...conflict.versions],
      })),
      index: {
        ...withDifference.index,
        stamps: {
          ...withDifference.index.stamps,
          [key]: { at: withDifference.index.stamps?.[key]?.at, id },
        },
      },
    });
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

/** The whole browser storage, to switch between two devices. */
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

describe('a value brought back by undo, then merged again (ADR-028)', () => {
  beforeEach(() => newVault());

  /** A holds "mine", settles B's "theirs", B hears of it, and A undoes. */
  async function undoAfterTheOtherDeviceHeard<T>(
    write: (value: T) => Promise<unknown>,
    read: () => Promise<unknown>,
    mine: T,
    theirs: T,
    use: 'local' | 'other' = 'other',
    base?: T,
  ) {
    // With a base, both devices start from one vault and change the same item.
    if (base !== undefined) await write(base);
    const common = await dump();
    await write(mine);
    const a0 = await dump();
    if (base === undefined) await newVault();
    else await swap(common);
    await write(theirs);
    const b0 = await dump();
    const fromB = await vault.exportVaultBackup(FILE_PASS);

    await swap(a0);
    await importFile(fromB);
    const ids = (await vault.listDivergences()).map((d) => d.id);
    await vault.resolveDivergences(ids, use);
    const fromA = await vault.exportVaultBackup(FILE_PASS);
    const a1 = await dump();

    await swap(b0);
    await importFile(fromA);
    const newFromB = await vault.exportVaultBackup(FILE_PASS);

    await swap(a1);
    await vault.undoLastMerge();
    expect(await read()).toEqual(mine);
    await importFile(newFromB);
  }

  const differences = async () => (await vault.listDivergences()).map((d) => d.label);

  it('lists a password as a difference and keeps it', async () => {
    const read = async () => (await logins(MINE))[0];
    await undoAfterTheOtherDeviceHeard((v: string) => save(MINE, v), read, 'mine', 'theirs');

    expect(await read()).toBe('mine');
    expect(await differences()).toEqual([`Login for ${MINE} (me)`]);
  });

  it('lists a personal data field as a difference and keeps it', async () => {
    const read = async () => (await vault.getPersonalData()).city;
    await undoAfterTheOtherDeviceHeard(
      (city: string) => vault.setPersonalData({ city }),
      read,
      'Lisbon',
      'Porto',
    );

    expect(await read()).toBe('Lisbon');
    expect(await differences()).toEqual(['Personal data: City']);
  });

  const offered = async () =>
    (await vault.readSnapshot()).conflicts.map((conflict) => JSON.stringify(conflict.item.value));

  // Keeping one's own value rejects the other one, which the undo offers again.
  it('keeps offering the other password after undoing "keep mine"', async () => {
    const read = async () => (await logins(MINE))[0];
    const write = (v: string) => save(MINE, v);
    await undoAfterTheOtherDeviceHeard(write, read, 'mine', 'theirs', 'local');

    expect(await read()).toBe('mine');
    expect(await differences()).toEqual([`Login for ${MINE} (me)`]);
    expect(await offered()).toEqual([expect.stringContaining('theirs')]);
  });

  it('keeps offering the other personal data after undoing "keep mine"', async () => {
    const read = async () => (await vault.getPersonalData()).city;
    const write = (city: string) => vault.setPersonalData({ city });
    await undoAfterTheOtherDeviceHeard(write, read, 'Lisbon', 'Porto', 'local');

    expect(await read()).toBe('Lisbon');
    expect(await differences()).toEqual(['Personal data: City']);
    expect(await offered()).toEqual(['"Porto"']);
  });

  it('keeps offering the other custom field after undoing "keep mine"', async () => {
    const field = async () => (await vault.getPersonalData()).customFields?.[0];
    const read = async () => (await field())?.value;
    const write = async (value: string) =>
      vault.saveCustomField({ id: (await field())?.id, label: 'Badge', value });
    await undoAfterTheOtherDeviceHeard(write, read, 'mine', 'theirs', 'local', 'base');

    expect(await read()).toBe('mine');
    expect(await differences()).toEqual(['Custom field: Badge']);
    expect(await offered()).toEqual([expect.stringContaining('theirs')]);
  });

  it('keeps offering the other rule after undoing "keep mine"', async () => {
    const read = async () => (await vault.readSnapshot()).index.policies[0]?.action;
    const write = (action: 'ask' | 'real' | 'alias') =>
      vault.setPolicy({ scope: { kind: 'origin', origin: MINE }, fieldType: 'email', action });
    await undoAfterTheOtherDeviceHeard(write, read, 'real', 'alias', 'local', 'ask');

    expect(await read()).toBe('real');
    expect(await differences()).toEqual([
      `Rule for ${PERSONAL_DATA_FIELD_LABELS.email} on ${MINE}`,
    ]);
    expect(await offered()).toEqual(['"alias"']);
  });
});

it('takes no username and an empty one for the same account', async () => {
  const login = (username: string | null) =>
    ({ kind: 'password', username, password: 'same' }) as const;
  await newVault();
  await vault.saveCredential(MINE, login(''));
  const file = await vault.exportVaultBackup(FILE_PASS);
  await newVault();
  await vault.saveCredential(MINE, login(null));

  await importFile(file);

  expect(await vault.listDivergences()).toEqual([]);
});

const addy = () =>
  vault.updateVaultIndex((draft) => ({
    ...draft,
    aliasProviderConfig: { provider: 'addy', apiKey: 'key', domain: 'me.addy.io' },
  }));

/** addy.io with one alias that can be created and disabled. */
function fakeAddy() {
  fakeBrowser.permissions.contains = async () => true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      const alias = { id: 'id1', email: 'z@me.addy.io', active: true, description: '' };
      if (init?.method === 'POST') return Response.json({ data: alias }, { status: 201 });
      return Response.json({ data: [], meta: { current_page: 1, last_page: 1 } });
    }),
  );
}

async function mergedWithDataToDelete() {
  const file = await otherVaultFile();
  await thisDevice();
  await addy();
  fakeAddy();
  await vault.getOrCreateSiteAlias(MINE);
  await vault.setPersonalData({ nationalId: '123' });
  await vault.saveCustomField({ id: undefined, label: 'Badge', value: '7' });
  await vault.recordDisclosure(MINE, ['email'], { email: 'real' }, []);
  await importFile(file);
  expect(await vault.hasUndoState()).toBe(true);
}

it('does not undo the disabling of an alias', async () => {
  await mergedWithDataToDelete();

  await vault.disableSiteAlias(MINE);

  expect(await vault.hasUndoState()).toBe(false);
  expect(await vault.findSiteAlias(MINE)).toBeNull();
});

const extensionPage = () => ({
  sender: { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL('/options.html') },
});

const connect = (provider: 'addy' | 'simplelogin', apiKey: string) => {
  fakeBrowser.permissions.contains = async () => true;
  fakeBrowser.permissions.remove = async () => true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/user_info')) return Response.json({ is_premium: false });
      if (url.endsWith('/domain-options')) return Response.json({ data: ['me.addy.io'] });
      return Response.json({ data: { username: 'me', subscription: null } });
    }),
  );
  return vault.handleAliasConnect(
    { type: 'ALIAS_CONNECT', payload: { provider, apiKey } },
    extensionPage(),
  );
};

/** This device on addy.io, after importing a file that held another addy.io key. */
async function mergedWithAnotherKey() {
  await newVault();
  await connect('addy', 'other-key');
  const file = await vault.exportVaultBackup(FILE_PASS);
  await newVault();
  await connect('addy', 'old-key');
  await importFile(file);
  expect(await vault.listDivergences()).toHaveLength(1);
  expect(await vault.hasUndoState()).toBe(true);
}

it('keeps no key of the service switched away from, in the undo state or a difference', async () => {
  await mergedWithAnotherKey();

  await connect('simplelogin', 'sl-key');

  expect(await vault.hasUndoState()).toBe(false);
  expect(await vault.listDivergences()).toEqual([]);
  expect((await vault.readSnapshot()).conflicts).toEqual([]);
  await expect(vault.undoLastMerge()).rejects.toThrow('no merge to undo');
  expect((await vault.readSnapshot()).index.aliasProviderConfig.apiKey).toBe('sl-key');
});

it('keeps the undo state and the difference when the same service is reconnected', async () => {
  await mergedWithAnotherKey();

  await connect('addy', 'new-key');

  expect(await vault.hasUndoState()).toBe(true);
  expect(await vault.listDivergences()).toHaveLength(1);
});

it('keeps no undo state when a resolution takes the other service', async () => {
  await newVault();
  await connect('simplelogin', 'sl-key');
  const file = await vault.exportVaultBackup(FILE_PASS);
  await newVault();
  await connect('addy', 'old-key');
  await importFile(file);
  expect(await vault.hasUndoState()).toBe(true);
  const ids = (await vault.listDivergences()).map((d) => d.id);

  await vault.resolveDivergences(ids, 'other');

  expect((await vault.readSnapshot()).index.aliasProviderConfig.apiKey).toBe('sl-key');
  expect(await vault.hasUndoState()).toBe(false);
});

it('keeps the undo state when a resolution stays on the same service', async () => {
  await mergedWithAnotherKey();
  const ids = (await vault.listDivergences()).map((d) => d.id);

  await vault.resolveDivergences(ids, 'other');

  expect((await vault.readSnapshot()).index.aliasProviderConfig.apiKey).toBe('other-key');
  await vault.undoLastMerge();
  expect((await vault.readSnapshot()).index.aliasProviderConfig.apiKey).toBe('old-key');
});

const DELETIONS: [string, () => Promise<unknown>][] = [
  ['a login', () => vault.deleteCredential(MINE, 'password', 'me')],
  ['all records', () => vault.deleteRecords(null)],
  ['a personal data field', () => vault.setPersonalData({ nationalId: '' })],
  [
    'a custom field',
    async () => {
      const { customFields } = await vault.getPersonalData();
      await vault.deleteCustomField(customFields?.[0]?.id as string);
    },
  ],
  [
    'the addy.io account',
    async () => {
      fakeBrowser.permissions.remove = async () => true;
      await vault.handleAliasDisconnect({ type: 'ALIAS_DISCONNECT' }, extensionPage());
    },
  ],
  ['an alias', () => vault.disableSiteAlias(MINE)],
];

/** What the deletions above remove, to tell whether one of them landed. */
async function deletable() {
  const { index, personalData, sitePayloads } = await vault.readSnapshot();
  return JSON.stringify([
    sitePayloads[MINE],
    personalData,
    index.privacyLedger,
    index.aliasProviderConfig,
  ]);
}

describe.each(DELETIONS)('a worker stopped while deleting %s', (_name, remove) => {
  // The worker dies at the n-th storage write of the deletion.
  it.each([1, 2, 3, 4])('before write %i never leaves it undoable', async (n) => {
    await mergedWithDataToDelete();
    const before = await deletable();
    const { set, remove: drop } = fakeBrowser.storage.local;
    let writes = 0;
    const stopping = <A>(real: (arg: A) => Promise<void>) =>
      (async (arg: A) => {
        if (++writes >= n) throw new Error('worker stopped');
        await real.call(fakeBrowser.storage.local, arg);
      }) as never;
    fakeBrowser.storage.local.set = stopping(set);
    fakeBrowser.storage.local.remove = stopping(drop);

    await remove().catch(() => {});
    fakeBrowser.storage.local.set = set;
    fakeBrowser.storage.local.remove = drop;

    const deleted = (await deletable()) !== before;
    expect(deleted && (await vault.hasUndoState())).toBe(false);
  });
});
