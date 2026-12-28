// Two vaults created separately, joined through a real backup file (ADR-024).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setAppSettings } from '../../../../background/settings/storage';
import { base64ToBytes, bytesToBase64 } from '../../../../shared/bytes';
import type { VaultBackupBundle } from '../../../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../../../shared/origin';
import { generatePersonaValues } from '../../../../shared/persona/generator';
import type { AliasProviderConfig } from '../../../../shared/vault-schema';

const PASS = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';
const BOTH = normalizeOrigin('https://both.example');
const MINE = normalizeOrigin('https://mine.example');
const THEIRS = normalizeOrigin('https://theirs.example');

async function load() {
  vi.resetModules();
  return {
    ...(await import('../../../../background/vault/setup')),
    ...(await import('../../../../background/vault/export')),
    ...(await import('../../../../background/vault/importBackup')),
    ...(await import('../../../../background/vault/snapshot')),
    ...(await import('../../../../background/vault/merge')),
    ...(await import('../../../../background/vault/crypto')),
    ...(await import('../../../../background/vault/keys')),
    ...(await import('../../../../background/vault/credentials/storage')),
    ...(await import('../../../../background/vault/personalData/storage')),
    ...(await import('../../../../background/policy/storage')),
    ...(await import('../../../../background/policy/ledger')),
    ...(await import('../../../../background/policy/submissions')),
    ...(await import('../../../../background/identity/storage')),
    ...(await import('../../../../background/identity/siteRoot')),
    ...(await import('../../../../background/firewall/syntheticGenerator')),
  };
}

let vault: Awaited<ReturnType<typeof load>>;

/** A brand new profile with its own vault: nothing is shared with the last one. */
async function newVault() {
  fakeBrowser.reset();
  await setAppSettings({ consentAccepted: true });
  vault = await load();
  await vault.createRootIdentity(PASS);
}

const password = (value: string, username = 'me') =>
  ({ kind: 'password', username, password: value }) as const;

const save = (origin: CanonicalOrigin, value: string) =>
  vault.saveCredential(origin, password(value));

const logins = async (origin: CanonicalOrigin) =>
  (await vault.getCredentials(origin)).map((c) => (c.kind === 'password' ? c.password : ''));

async function fakeEmail(origin: CanonicalOrigin): Promise<string> {
  const { index } = await vault.readSnapshot();
  const { rootSecret, salt } = vault.siteSecret(index, origin);
  return vault.generateSyntheticValue('email', origin, rootSecret, salt);
}

const sendFake = (origin: CanonicalOrigin) =>
  vault.recordDisclosure(origin, ['email'], { email: 'synthetic' }, []);

const identifier = async (origin: CanonicalOrigin) =>
  (await vault.getServiceIdentity(origin))?.identifierB64;

type Payload = Awaited<ReturnType<typeof vault.readSnapshot>>;

const storage = async () => JSON.stringify(await fakeBrowser.storage.local.get(null));

const exportFile = () => vault.exportVaultBackup(FILE_PASS);
const importFile = (file: VaultBackupBundle) => vault.importBackup(file, FILE_PASS);

/** Everything a merge may change, without the storage keys and random IVs. */
async function contents() {
  const { index, personalData, sitePayloads, conflicts } = await vault.readSnapshot();
  return { index, personalData, sitePayloads, conflicts };
}

beforeEach(() => newVault());

describe('importing a backup into an existing vault', () => {
  it('adds what only the file has and keeps every value and key each site knows', async () => {
    await save(THEIRS, 'their-password');
    await sendFake(THEIRS);
    await sendFake(BOTH);
    await vault.setPersonalData({ phone: '+55 11 1111-1111' });
    await vault.setHighTrustOrigin(THEIRS, true);
    const theirEmail = await fakeEmail(THEIRS);
    const theirBoth = await fakeEmail(BOTH);
    const theirKey = await identifier(THEIRS);
    const file = await exportFile();

    await newVault();
    await save(MINE, 'my-password');
    await sendFake(MINE);
    await sendFake(BOTH);
    const myEmail = await fakeEmail(MINE);
    const myBoth = await fakeEmail(BOTH);
    const myKey = await identifier(MINE);
    expect(theirBoth).not.toBe(myBoth);

    await importFile(file);

    expect(await logins(THEIRS)).toEqual(['their-password']);
    expect(await logins(MINE)).toEqual(['my-password']);
    expect((await vault.getPersonalData()).phone).toBe('+55 11 1111-1111');
    expect(await vault.getHighTrustOrigins()).toEqual([THEIRS]);
    expect(await fakeEmail(THEIRS)).toBe(theirEmail);
    expect(await fakeEmail(MINE)).toBe(myEmail);
    expect(await identifier(THEIRS)).toBe(theirKey);
    expect(await identifier(MINE)).toBe(myKey);
    // A site both sent a fake value to: this device's stays until the user picks.
    expect(await fakeEmail(BOTH)).toBe(myBoth);
    const [difference] = await vault.listDivergences();
    expect(difference?.local).toContain(myBoth);
    expect(difference?.other).toContain(theirBoth);
    expect(difference?.hasPassword).toBe(false);

    await vault.resolveDivergences([difference?.id as string], 'other');
    expect(await fakeEmail(BOTH)).toBe(theirBoth);
  });

  it('gives a site only the file sent a fake value to the value it knows', async () => {
    await sendFake(BOTH);
    await save(BOTH, 'same');
    const theirs = await fakeEmail(BOTH);
    const theirKey = await identifier(BOTH);
    const file = await exportFile();

    await newVault();
    await save(BOTH, 'same');
    await importFile(file);

    expect(await fakeEmail(BOTH)).toBe(theirs);
    expect(await identifier(BOTH)).toBe(theirKey);
    expect(await vault.listDivergences()).toEqual([]);
    expect(await logins(BOTH)).toEqual(['same']);
  });

  it('keeps a fake value stable after the records of the site were deleted', async () => {
    await sendFake(THEIRS);
    const theirs = await fakeEmail(THEIRS);
    await vault.deleteRecords(THEIRS);
    const file = await exportFile();

    await newVault();
    await importFile(file);

    expect(await fakeEmail(THEIRS)).toBe(theirs);
  });

  it('a restore of the merged vault keeps the imported roots', async () => {
    await sendFake(THEIRS);
    const theirs = await fakeEmail(THEIRS);
    const file = await exportFile();
    await newVault();
    await importFile(file);
    const merged = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(merged, FILE_PASS, PASS);

    expect(await fakeEmail(THEIRS)).toBe(theirs);
  });

  it('writes nothing on preview, and describes the change without secrets', async () => {
    await save(THEIRS, 'their-password');
    await vault.setPersonalData({ nationalId: '123.456.789-00' });
    const file = await exportFile();
    await newVault();
    const before = await storage();

    const changes = await vault.previewBackupImport(file, FILE_PASS);

    expect(await storage()).toBe(before);
    expect(changes).toContainEqual({ kind: 'add', label: `Login for ${THEIRS} (me)` });
    expect(changes).toContainEqual({ kind: 'add', label: 'Personal data: National ID' });
    expect(JSON.stringify(changes)).not.toMatch(/their-password|123\.456/);
  });

  it('has no effect with a wrong passphrase or a damaged file', async () => {
    await save(THEIRS, 'their-password');
    const file = await exportFile();
    await newVault();
    const before = await storage();
    const damaged = { ...file, ciphertextB64: file.ciphertextB64.slice(8) };

    await expect(vault.importBackup(file, 'wrong passphrase!')).rejects.toThrow();
    await expect(importFile(damaged)).rejects.toThrow();
    await expect(vault.previewBackupImport(damaged, FILE_PASS)).rejects.toThrow();

    expect(await storage()).toBe(before);
  });

  it('writes the whole result in one call, so a failure leaves the vault as it was', async () => {
    await save(THEIRS, 'their-password');
    await save(BOTH, 'their-both');
    const file = await exportFile();
    await newVault();
    await save(BOTH, 'my-both');
    const before = await storage();

    const set = vi
      .spyOn(fakeBrowser.storage.local, 'set')
      .mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));
    await expect(importFile(file)).rejects.toThrow('quota');
    expect(set).toHaveBeenCalledTimes(1);
    expect(await storage()).toBe(before);

    set.mockClear();
    await importFile(file);
    expect(set).toHaveBeenCalledTimes(1);
    set.mockRestore();
    expect(await logins(THEIRS)).toEqual(['their-password']);
  });

  it('does not lose a login saved while the import runs', async () => {
    await save(THEIRS, 'their-password');
    const file = await exportFile();
    await newVault();
    await save(MINE, 'old');

    await Promise.all([importFile(file), save(MINE, 'new')]);

    expect(await logins(MINE)).toEqual(['new']);
    expect(await logins(THEIRS)).toEqual(['their-password']);
  });

  it('importing the same file twice changes nothing the second time', async () => {
    await save(THEIRS, 'their-password');
    await save(BOTH, 'their-both');
    await sendFake(BOTH);
    await vault.handleFieldsSubmitted({
      type: 'FIELDS_SUBMITTED',
      payload: {
        origin: BOTH,
        fields: [{ label: 'Mail', filledByExtension: true, dataType: 'email' }],
      },
    });
    const file = await exportFile();
    await newVault();
    await save(BOTH, 'my-both');
    await sendFake(BOTH);

    await importFile(file);
    const once = await contents();
    await importFile(file);

    expect(await contents()).toEqual(once);
    expect(await vault.previewBackupImport(file, FILE_PASS)).toEqual([]);
    expect(once.index.privacyLedger).toHaveLength(2);
    expect(once.index.submissionHistory).toHaveLength(1);
  });

  it('propagates deletions without storing what was deleted', async () => {
    await save(BOTH, 'doomed-password');
    await vault.setPersonalData({ street: 'Doomed Street 1' });
    await vault.setPolicy({ scope: { kind: 'global' }, fieldType: 'firstName', action: 'deny' });
    await vault.setHighTrustOrigin(BOTH, true);
    await sendFake(BOTH);
    const old = await exportFile();

    // The same data, restored on a second device, then deleted there.
    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(old, FILE_PASS, PASS);
    await vault.deleteCredential(BOTH, 'password', 'me');
    await vault.setPersonalData({ street: '' });
    await vault.deletePolicy({ kind: 'global' }, 'firstName');
    await vault.setHighTrustOrigin(BOTH, false);
    await vault.deleteRecords(BOTH);
    const afterDeleting = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(old, FILE_PASS, PASS);
    await importFile(afterDeleting);

    const { index, personalData, sitePayloads, conflicts } = await contents();
    expect(sitePayloads[BOTH]?.credentials).toEqual([]);
    expect(personalData.street).toBeUndefined();
    expect(index.policies).toEqual([]);
    expect(index.highTrustOrigins).toEqual([]);
    expect(index.privacyLedger).toEqual([]);
    expect(conflicts).toEqual([]);
    expect(JSON.stringify([index, personalData, sitePayloads])).not.toContain('doomed');
    expect(JSON.stringify([index, personalData, sitePayloads])).not.toContain('Doomed');

    // The older file cannot bring them back.
    await importFile(old);
    expect(await logins(BOTH)).toEqual([]);
    expect((await vault.getPersonalData()).street).toBeUndefined();
    expect(await vault.getPolicies()).toEqual([]);
  });

  it('takes a newer value from a copy of the same vault without asking', async () => {
    await save(BOTH, 'first');
    const old = await exportFile();
    await save(BOTH, 'second');
    const newer = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(old, FILE_PASS, PASS);
    await importFile(newer);

    expect(await logins(BOTH)).toEqual(['second']);
    expect(await vault.listDivergences()).toEqual([]);
  });
});

describe('differences', () => {
  it('names the service on each side of an alias account difference', async () => {
    const connect = async (aliasProviderConfig: AliasProviderConfig) => {
      const { updateVaultIndex } = await import('../../../../background/vault/storage');
      await updateVaultIndex((draft) => ({ ...draft, aliasProviderConfig }));
    };
    await connect({ provider: 'simplelogin', apiKey: 'sl-key', plan: 'free' });
    const file = await exportFile();
    await newVault();
    await connect({ provider: 'addy', apiKey: 'addy-key', domain: 'me.anonaddy.me' });
    await importFile(file);

    expect(await vault.listDivergences()).toMatchObject([
      { local: 'addy.io: me.anonaddy.me', other: 'SimpleLogin: connected account' },
    ]);
  });

  async function seedAlias(email: string, id: string) {
    const { updateSitePayload, readVaultIndex } = await import(
      '../../../../background/vault/storage'
    );
    const { deriveSitePayloadKey } = await import('../../../../background/vault/siteKey');
    const meta = await vault.createServiceIdentity(BOTH);
    const root = base64ToBytes((await readVaultIndex()).rootIdentity.rootSecretB64);
    await updateSitePayload(
      meta.payloadStorageKey,
      await deriveSitePayloadKey(root, BOTH),
      (draft) => ({
        ...draft,
        aliases: [
          {
            provider: 'addy',
            providerAliasId: id,
            field: 'email',
            value: email,
            note: null,
            createdAt: 1,
            active: true,
          },
        ],
      }),
    );
  }

  async function twoDifferingVaults(): Promise<VaultBackupBundle> {
    await save(BOTH, 'their-secret');
    await vault.setPersonalData({ firstName: 'Their Name' });
    await vault.setPolicy({ scope: { kind: 'global' }, fieldType: 'phone', action: 'synthetic' });
    await seedAlias('their@alias.example', 'b');
    const file = await exportFile();
    await newVault();
    await save(BOTH, 'my-secret');
    await vault.setPersonalData({ firstName: 'My Name' });
    await vault.setPolicy({ scope: { kind: 'global' }, fieldType: 'phone', action: 'deny' });
    await seedAlias('my@alias.example', 'a');
    await importFile(file);
    return file;
  }

  const current = async () => ({
    password: (await logins(BOTH))[0],
    name: (await vault.getPersonalData()).firstName,
    rule: (await vault.getPolicies())[0]?.action,
    alias: (await vault.readSnapshot()).sitePayloads[BOTH]?.aliases[0]?.value,
  });
  const mine = { password: 'my-secret', name: 'My Name', rule: 'deny', alias: 'my@alias.example' };
  const theirs = {
    password: 'their-secret',
    name: 'Their Name',
    rule: 'synthetic',
    alias: 'their@alias.example',
  };

  it('keeps both, uses this device’s, and lists no password until asked', async () => {
    await twoDifferingVaults();

    expect(await current()).toEqual(mine);
    const list = await vault.listDivergences();
    expect(list.map((d) => d.label)).toEqual([
      `E-mail alias for ${BOTH}`,
      `Login for ${BOTH} (me)`,
      'Personal data: First name',
      'Rule for Phone on all sites',
    ]);
    expect(JSON.stringify(list)).not.toMatch(/their-secret|my-secret/);
    expect(list[0]).toMatchObject({
      local: 'addy.io: my@alias.example',
      other: 'addy.io: their@alias.example',
    });
    const login = list.find((d) => d.hasPassword);
    expect(await vault.revealDivergence(login?.id as string)).toEqual({
      local: 'my-secret',
      other: 'their-secret',
    });
  });

  it.each([
    ['local', mine],
    ['other', theirs],
  ] as const)('resolves all for %s, and the file does not raise them again', async (use, then) => {
    const file = await twoDifferingVaults();
    const fetch = vi.spyOn(globalThis, 'fetch');

    await vault.resolveDivergences(
      (await vault.listDivergences()).map((d) => d.id),
      use,
    );

    expect(await current()).toEqual(then);
    expect(await vault.listDivergences()).toEqual([]);
    await importFile(file);
    expect(await current()).toEqual(then);
    expect(await vault.listDivergences()).toEqual([]);
    // The alias left out stays at addy.io.
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it('resolves one and leaves the rest', async () => {
    await twoDifferingVaults();
    const list = await vault.listDivergences();

    await vault.resolveDivergences([list.find((d) => d.hasPassword)?.id as string], 'other');

    expect(await current()).toEqual({ ...mine, password: 'their-secret' });
    expect(await vault.listDivergences()).toHaveLength(3);
  });

  it('a resolution reaches the other vault through its next import', async () => {
    const theirFile = await twoDifferingVaults();
    await vault.resolveDivergences(
      (await vault.listDivergences()).map((d) => d.id),
      'local',
    );
    const resolved = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(theirFile, FILE_PASS, PASS);
    await importFile(resolved);

    expect(await current()).toEqual(mine);
    expect(await vault.listDivergences()).toEqual([]);
  });

  it('deleting a login discards the other password waiting for it', async () => {
    await twoDifferingVaults();

    await vault.deleteCredential(BOTH, 'password', 'me');

    const { conflicts } = await vault.readSnapshot();
    expect(JSON.stringify(conflicts)).not.toContain('their-secret');
    expect((await vault.listDivergences()).map((d) => d.label)).not.toContain(
      `Login for ${BOTH} (me)`,
    );
  });
});

/** A file holding whatever `change` leaves of the current vault. */
async function craft(change: (payload: Payload) => void): Promise<VaultBackupBundle> {
  const base = await exportFile();
  const payload = structuredClone(await vault.readSnapshot());
  change(payload);
  const salt = vault.randomBytes(32);
  const key = await vault.deriveBackupExportKey(FILE_PASS, salt, vault.DEFAULT_ARGON2_PARAMS);
  const { iv, ciphertext } = await vault.encryptBlob(
    key,
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return {
    ...base,
    argon2SaltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(ciphertext),
  };
}

const resolveAll = async (use: 'local' | 'other') =>
  vault.resolveDivergences(
    (await vault.listDivergences()).map((d) => d.id),
    use,
  );

/** A separate vault that sent its own fake e-mail, as a file. */
async function sentVault(): Promise<VaultBackupBundle> {
  await newVault();
  await sendFake(BOTH);
  return exportFile();
}

describe('every other version is its own difference', () => {
  it('a third vault keeps the fake e-mail it gave out, and is asked', async () => {
    const fb = await sentVault();
    await newVault();
    await sendFake(BOTH);
    await importFile(fb);
    await resolveAll('local');
    const fa = await exportFile();

    await newVault();
    await sendFake(BOTH);
    const mine = await fakeEmail(BOTH);

    expect(await vault.previewBackupImport(fa, FILE_PASS)).toContainEqual({
      kind: 'conflict',
      label: `Generated values for ${BOTH}`,
    });
    await importFile(fa);

    expect(await fakeEmail(BOTH)).toBe(mine);
    expect(await vault.listDivergences()).toHaveLength(1);
  });

  it('a third vault file imported after a resolution is listed', async () => {
    const fb = await sentVault();
    const fc = await sentVault();
    await newVault();
    await sendFake(BOTH);
    await importFile(fb);
    await resolveAll('local');

    await importFile(fc);
    expect(await vault.listDivergences()).toHaveLength(1);
    await importFile(fb);
    expect(await vault.listDivergences()).toHaveLength(1);
  });

  it('two unresolved vaults are both listed, and taking all keeps one listed', async () => {
    const fb = await sentVault();
    const fc = await sentVault();
    await newVault();
    await sendFake(BOTH);
    await importFile(fb);
    await importFile(fc);

    const list = await vault.listDivergences();
    expect(new Set(list.map((d) => d.id)).size).toBe(2);
    await resolveAll('other');
    expect(await vault.listDivergences()).toHaveLength(1);
  });

  const unversioned = (payload: Payload) => {
    payload.index.stamps = undefined;
    payload.index.dismissed = undefined;
  };

  it('lists a third password from files with no change times', async () => {
    await save(BOTH, 'b');
    const fb = await craft(unversioned);
    await newVault();
    await save(BOTH, 'c');
    const fc = await craft(unversioned);
    await newVault();
    await save(BOTH, 'a');
    await importFile(fb);
    await resolveAll('local');

    await importFile(fc);
    expect(await vault.listDivergences()).toHaveLength(1);
    await resolveAll('local');
    await importFile(fb);
    await importFile(fc);
    expect(await vault.listDivergences()).toEqual([]);
  });

  it('does not reopen the same password that arrived in two files', async () => {
    await save(BOTH, 'other');
    const fb = await exportFile();
    await newVault();
    await save(BOTH, 'other');
    const fc = await exportFile();
    await newVault();
    await save(BOTH, 'mine');
    await importFile(fb);
    await importFile(fc);
    expect(await vault.listDivergences()).toHaveLength(1);

    await resolveAll('local');
    await importFile(fb);
    await importFile(fc);

    expect(await vault.listDivergences()).toEqual([]);
    const { index } = await vault.readSnapshot();
    expect(JSON.stringify(index.dismissed)).not.toMatch(/other|mine/);
  });

  it('names the items of an older vault once, so a resolution still reaches it', async () => {
    await save(BOTH, 'theirs');
    const { updateVaultIndex } = await import('../../../../background/vault/storage');
    await updateVaultIndex((draft) => ({ ...draft, stamps: undefined }));
    const theirFile = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(theirFile, FILE_PASS, PASS);
    const restored = (await vault.readSnapshot()).index.stamps;
    await newVault();
    await save(BOTH, 'mine');
    await importFile(theirFile);
    await resolveAll('local');
    const resolved = await exportFile();

    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(theirFile, FILE_PASS, PASS);
    expect((await vault.readSnapshot()).index.stamps).toEqual(restored);
    await importFile(resolved);

    expect(await logins(BOTH)).toEqual(['mine']);
    expect(await vault.listDivergences()).toEqual([]);
  });
});

describe('a file that would damage the vault is refused whole', () => {
  const badRoot = { rootSecretB64: '%%%', saltB64: '%%%' };
  const shortRoot = { rootSecretB64: 'c2VjcmV0', saltB64: 'c2VjcmV0' };
  const identity = (value: { rootSecretB64: string; saltB64: string }) => (p: Payload) => {
    p.conflicts = [{ at: 1, versions: ['x'], item: { type: 'identity', origin: BOTH, value } }];
  };
  const records = JSON.stringify(['records', '']);

  it.each<[string, (payload: Payload) => void]>([
    [
      'an identity under another site',
      (p) => {
        Object.assign(p.index.serviceIdentities[BOTH] ?? {}, { origin: 'https://evil.example' });
      },
    ],
    [
      'a payload under another site',
      (p) => {
        Object.assign(p.sitePayloads[BOTH] ?? {}, { origin: 'https://evil.example' });
      },
    ],
    [
      'a root that is not base64',
      (p) => {
        p.index.siteRoots = { [THEIRS]: badRoot };
      },
    ],
    [
      'a root of the wrong size',
      (p) => {
        p.index.siteRoots = { [THEIRS]: shortRoot };
      },
    ],
    ['a bad root in a difference', identity(badRoot)],
    [
      'a bad vault secret',
      (p) => {
        p.index.rootIdentity.rootSecretB64 = '%%%';
      },
    ],
    [
      'a site that is not canonical',
      (p) => {
        const origin = 'HTTPS://BOTH.example/x';
        const meta = p.index.serviceIdentities[BOTH];
        if (meta) p.index.serviceIdentities[origin] = { ...meta, origin };
        p.sitePayloads[origin] = { origin, credentials: [], aliases: [] };
      },
    ],
    [
      'a site that is not a URL',
      (p) => {
        p.sitePayloads['not a url'] = { origin: 'not a url', credentials: [], aliases: [] };
      },
    ],
    [
      'a Safe Mode site that is not canonical',
      (p) => {
        p.index.highTrustOrigins = ['https://both.example/'];
      },
    ],
    [
      'a change dated far in the future',
      (p) => {
        p.index.stamps = { [records]: { at: 1e300, deleted: true } };
      },
    ],
    [
      'a change dated past the clock allowance',
      (p) => {
        p.index.stamps = { [records]: { at: Date.now() + 25 * 3_600_000, deleted: true } };
      },
    ],
  ])('%s', async (_, change) => {
    await save(BOTH, 'theirs');
    const bad = await craft(change);
    await newVault();
    await save(MINE, 'mine');
    const before = await storage();

    await expect(vault.previewBackupImport(bad, FILE_PASS)).rejects.toThrow();
    await expect(importFile(bad)).rejects.toThrow();

    expect(await storage()).toBe(before);
  });

  it('a refused far-future deletion erases nothing later on', async () => {
    const bad = await craft((p) => {
      p.index.stamps = {
        [records]: { at: 1e300, deleted: true },
        [JSON.stringify(['login', BOTH, 'password', 'me'])]: { at: 1e300, deleted: true },
      };
    });
    await newVault();
    const harmless = await exportFile();

    await newVault();
    await expect(importFile(bad)).rejects.toThrow('dated in the future');
    await save(BOTH, 'created-after');
    await sendFake(BOTH);
    await importFile(harmless);

    expect(await logins(BOTH)).toEqual(['created-after']);
    expect((await vault.readSnapshot()).index.privacyLedger).toHaveLength(1);
  });

  it('accepts a clock a few hours ahead', async () => {
    const file = await craft((p) => {
      p.index.stamps = { [records]: { at: Date.now() + 23 * 3_600_000, deleted: true } };
    });
    await newVault();
    await expect(importFile(file)).resolves.toBeUndefined();
  });
});

describe('a value and its change time are written together', () => {
  /** Runs `during` while the first write is on its way to storage. */
  function holdFirstSet(during: () => void) {
    const real = fakeBrowser.storage.local.set.bind(fakeBrowser.storage.local);
    let first = true;
    return vi
      .spyOn(fakeBrowser.storage.local, 'set')
      .mockImplementation(async (items: Record<string, unknown>) => {
        if (first) {
          first = false;
          during();
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
        return real(items);
      });
  }

  async function restore(file: VaultBackupBundle) {
    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(file, FILE_PASS, PASS);
  }

  it.each<[string, () => Promise<unknown>, () => Promise<unknown>]>([
    ['login', () => vault.deleteCredential(BOTH, 'password', 'me'), () => logins(BOTH)],
    [
      'personal data',
      () => vault.setPersonalData({ street: '' }),
      async () => [(await vault.getPersonalData()).street].filter(Boolean),
    ],
  ])('a waiting import does not bring a deleted %s back', async (_, remove, left) => {
    await save(BOTH, 'p');
    await vault.setPersonalData({ street: 'Street' });
    const file = await exportFile();
    await restore(file);
    let importing: Promise<void> | undefined;
    const spy = holdFirstSet(() => {
      importing = importFile(file);
    });

    await remove();
    await importing;
    spy.mockRestore();

    expect(await left()).toEqual([]);
  });

  it('a login created again survives a worker that stops after its first write', async () => {
    await save(BOTH, 'p');
    await vault.deleteCredential(BOTH, 'password', 'me');
    const file = await exportFile();
    const real = fakeBrowser.storage.local.set.bind(fakeBrowser.storage.local);
    let writes = 0;
    const spy = vi
      .spyOn(fakeBrowser.storage.local, 'set')
      .mockImplementation(async (items: Record<string, unknown>) => {
        writes += 1;
        if (writes > 1) throw new Error('worker gone');
        return real(items);
      });

    await save(BOTH, 'new');
    spy.mockRestore();
    await importFile(file);

    expect(writes).toBe(1);
    expect(await logins(BOTH)).toEqual(['new']);
  });
});

// A choice names the chosen value anew: the other device rejected its old name.
describe('a kept value survives the other device keeping its own', () => {
  async function restore(file: VaultBackupBundle) {
    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(file, FILE_PASS, PASS);
  }

  /** Two vaults import each other and both keep their own; A is left loaded. */
  async function bothKeepTheirOwn(
    seedA: () => Promise<unknown>,
    seedB: () => Promise<unknown>,
    changeB: () => Promise<unknown> = async () => {},
  ) {
    await seedA();
    const a0 = await exportFile();
    await newVault();
    await seedB();
    const b0 = await exportFile();
    await importFile(a0);
    await resolveAll('local');
    await changeB();
    const fromB = await exportFile();
    await restore(a0);
    await importFile(b0);
    await resolveAll('local');
    await importFile(fromB);
  }

  /** A third, unrelated vault joins the loaded one. */
  async function joinThird(seed: () => Promise<unknown>) {
    const mine = await exportFile();
    await newVault();
    await seed();
    const third = await exportFile();
    await restore(mine);
    await importFile(third);
  }

  it('lists the passwords again, also after a third vault', async () => {
    await bothKeepTheirOwn(
      () => save(BOTH, 'a'),
      () => save(BOTH, 'b'),
    );
    expect(await logins(BOTH)).toEqual(['a']);
    expect(await vault.listDivergences()).toHaveLength(1);

    await joinThird(() => save(BOTH, 'c'));

    expect(await logins(BOTH)).toEqual(['a']);
    expect(await vault.listDivergences()).toHaveLength(2);
  });

  it('keeps the fake e-mail the site knows, also after a third vault', async () => {
    let mine = '';
    await bothKeepTheirOwn(
      async () => {
        await sendFake(BOTH);
        mine = await fakeEmail(BOTH);
      },
      () => sendFake(BOTH),
    );
    expect(await fakeEmail(BOTH)).toBe(mine);
    expect(await vault.listDivergences()).toHaveLength(1);

    await joinThird(() => sendFake(BOTH));

    expect(await fakeEmail(BOTH)).toBe(mine);
    expect(await vault.listDivergences()).toHaveLength(2);
  });

  it('does not take the password the other device changed afterwards', async () => {
    await bothKeepTheirOwn(
      () => vault.saveCredential(BOTH, password('a', 'work')),
      () => vault.saveCredential(BOTH, password('b', 'work')),
      () => vault.saveCredential(BOTH, password('b2', 'work')),
    );

    expect(await logins(BOTH)).toEqual(['a']);
    expect(await vault.listDivergences()).toHaveLength(1);
  });

  it('does not take the personal data the other device changed afterwards', async () => {
    await bothKeepTheirOwn(
      () => vault.setPersonalData({ phone: '1' }),
      () => vault.setPersonalData({ phone: '2' }),
      () => vault.setPersonalData({ phone: '3' }),
    );

    expect((await vault.getPersonalData()).phone).toBe('1');
    expect(await vault.listDivergences()).toHaveLength(1);
  });
});

describe('fake values other than the e-mail', () => {
  async function fake(field: 'phone' | 'street'): Promise<string> {
    const { index } = await vault.readSnapshot();
    const { rootSecret, salt } = vault.siteSecret(index, BOTH);
    return vault.generateSyntheticValue(field, BOTH, rootSecret, salt);
  }

  for (const sent of ['phone', 'street'] as const) {
    it(`keeps the fake ${sent} the site was given, on a new vault`, async () => {
      await vault.recordDisclosure(BOTH, [sent], { [sent]: 'synthetic' }, []);
      const before = await fake(sent);
      const file = await exportFile();

      await newVault();
      await importFile(file);

      expect(await fake(sent)).toBe(before);
    });
  }

  it('lists a site both vaults sent a fake phone, showing both sides', async () => {
    const send = () => vault.recordDisclosure(BOTH, ['phone'], { phone: 'synthetic' }, []);
    await send();
    const theirs = await fake('phone');
    const file = await exportFile();

    await newVault();
    await send();
    const mine = await fake('phone');
    await importFile(file);

    expect(await fake('phone')).toBe(mine);
    const [difference] = await vault.listDivergences();
    expect(difference?.label).toBe(`Generated values for ${BOTH}`);
    expect(difference?.local).toContain(mine);
    expect(difference?.other).toContain(theirs);
  });
});

describe('custom fields after a join', () => {
  const add = async (prefix: string, amount: number) => {
    for (let i = 0; i < amount; i++) {
      await vault.saveCustomField({ label: `${prefix}${i}`, value: 'x' });
    }
  };

  it('keeps every custom field of both vaults, past the limit for adding one', async () => {
    await add('a', 60);
    const file = await exportFile();
    await newVault();
    await add('b', 60);

    expect(await vault.previewBackupImport(file, FILE_PASS)).toHaveLength(60);
    await importFile(file);

    const fields = (await vault.getPersonalData()).customFields ?? [];
    expect(fields).toHaveLength(120);
    await expect(vault.saveCustomField({ label: 'one more', value: 'x' })).rejects.toThrow(
      /At most 100/,
    );
    const first = fields[0];
    if (!first) throw new Error('no field');
    await expect(vault.saveCustomField({ ...first, value: 'y' })).resolves.toBeTruthy();
  }, 60_000);

  it('can still edit the value of two fields that arrived with one label', async () => {
    await vault.saveCustomField({ label: 'Passport', value: 'A' });
    const file = await exportFile();
    await newVault();
    await vault.saveCustomField({ label: 'Passport', value: 'B' });
    await importFile(file);

    const fields = (await vault.getPersonalData()).customFields ?? [];
    expect(fields).toHaveLength(2);
    for (const field of fields) {
      await expect(vault.saveCustomField({ ...field, value: 'NEW' })).resolves.toBeTruthy();
    }
    const [first] = fields;
    if (!first) throw new Error('no field');
    await vault.saveCustomField({ ...first, label: 'Old passport', value: 'NEW' });
    await expect(vault.saveCustomField({ ...first, label: 'passport' })).rejects.toThrow(/already/);
  });
});

describe('the summaries of differing identities and ID rules', () => {
  const values = { ...generatePersonaValues('US'), firstName: 'Ada', city: 'Austin' };
  const persona = (email: string) => ({
    id: 'aaaaaaaa-1111',
    name: 'Shopping',
    country: 'US' as const,
    values: { ...values, email },
    createdAt: 1,
  });

  it('shows every value and names the identity of each rule', async () => {
    const phone = { scope: { kind: 'global' as const }, fieldType: 'phone' as const };
    await vault.transformVaultWithUndo(
      async (snapshot) => ({
        ...snapshot,
        personalData: { ...snapshot.personalData, personas: [persona('mine@example.com')] },
        index: {
          ...snapshot.index,
          policies: [{ ...phone, action: 'persona' as const, personaId: 'aaaaaaaa-1111' }],
        },
        conflicts: [
          { item: { type: 'persona' as const, value: persona('theirs@example.com') } },
          {
            item: {
              type: 'rule' as const,
              field: 'phone' as const,
              origin: null,
              value: 'persona' as const,
              personaId: 'gone-id',
            },
          },
          {
            item: {
              type: 'rule' as const,
              field: 'phone' as const,
              origin: null,
              value: 'persona' as const,
            },
          },
        ].map((c, i) => ({ ...c, at: i, versions: [`v${i}`] })),
      }),
      () => 'seed',
    );

    const list = await vault.listDivergences();
    const summaries = list.map((d) => [d.local, d.other]);

    const identity = summaries.find(([local]) => local?.startsWith('Shopping'));
    expect(identity?.[0]).toContain('mine@example.com');
    expect(identity?.[1]).toContain('theirs@example.com');
    expect(identity?.[1]).toContain(values.phone);
    expect(summaries).toContainEqual(['ID: Shopping (aaaaaaaa)', 'ID: gone-id']);
    expect(summaries).toContainEqual([
      'ID: Shopping (aaaaaaaa)',
      "ID: the site's or the default identity",
    ]);
  });
});
