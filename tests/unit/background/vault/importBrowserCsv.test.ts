// A browser's password export imported into an unlocked vault: nothing saved is
// overwritten, and the import is one undoable write.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { setAppSettings } from '../../../../background/settings/storage';
import { MAX_CSV_BYTES } from '../../../../shared/browserCsv';
import { ExtensionMessageSchema } from '../../../../shared/messages';
import { type CanonicalOrigin, normalizeOrigin } from '../../../../shared/origin';
import type { VaultIndex } from '../../../../shared/vault-schema';

const PASS = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';
const A = normalizeOrigin('https://a.example');
const B = normalizeOrigin('https://b.example');
const C = normalizeOrigin('https://c.example');

async function load() {
  vi.resetModules();
  return {
    ...(await import('../../../../background/vault/setup')),
    ...(await import('../../../../background/vault/export')),
    ...(await import('../../../../background/vault/importBackup')),
    ...(await import('../../../../background/vault/importBrowserCsv')),
    ...(await import('../../../../background/vault/snapshot')),
    ...(await import('../../../../background/vault/storage')),
    ...(await import('../../../../background/vault/unlock')),
    ...(await import('../../../../background/vault/credentials/storage')),
    ...(await import('../../../../background/identity/storage')),
    ...(await import('../../../../background/vault/handler')),
    ...(await import('../../../../background/router/registry')),
  };
}

let vault: Awaited<ReturnType<typeof load>>;

async function newVault() {
  fakeBrowser.reset();
  await setAppSettings({ consentAccepted: true });
  vault = await load();
  await vault.createRootIdentity(PASS);
}

beforeEach(() => newVault());

const CHROMIUM = 'name,url,username,password,note';
const FIREFOX =
  '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"';
type Row = [url: string, username: string, password: string, changedAt?: number];

const chromium = (...rows: Row[]) =>
  [CHROMIUM, ...rows.map(([url, username, password]) => `,${url},${username},${password},`)].join(
    '\n',
  );
const firefox = (...rows: Row[]) =>
  [
    FIREFOX,
    ...rows.map(
      ([url, username, password, at], i) =>
        `"${url}","${username}","${password}",,"","{guid-${i}}","1","1","${at ?? ''}"`,
    ),
  ].join('\n');

const save = (origin: CanonicalOrigin, username: string | null, password: string) =>
  vault.saveCredential(origin, { kind: 'password', username, password });

const passwords = async (origin: CanonicalOrigin) =>
  (await vault.getCredentials(origin)).map((c) => (c.kind === 'password' ? c.password : ''));

const storage = async () => JSON.stringify(await fakeBrowser.storage.local.get(null));
const storageKeys = async () => Object.keys(await fakeBrowser.storage.local.get(null)).sort();

async function contents() {
  const { index, personalData, sitePayloads, conflicts } = await vault.readSnapshot();
  return { index, personalData, sitePayloads, conflicts };
}

const extensionPage = () => ({
  sender: { id: fakeBrowser.runtime.id, url: fakeBrowser.runtime.getURL('/options.html') },
});
const webPage = () => ({ sender: { id: fakeBrowser.runtime.id, url: 'https://evil.example/' } });

const undoAction = () => vault.handleGetUndoAction({ type: 'GET_UNDO_ACTION' }, extensionPage());

const otherPasswords = async () =>
  Promise.all(
    (await vault.listDivergences()).map(async (d) => (await vault.revealDivergence(d.id)).other),
  );

describe('the two messages', () => {
  it('are vault messages accepted from the extension pages only', async () => {
    const csv = chromium([A, 'ana', 'pw-a']);
    expect(vault.registry.PREVIEW_BROWSER_IMPORT?.capability).toBe('vault');
    expect(vault.registry.IMPORT_BROWSER_CSV?.capability).toBe('vault');
    const before = await storage();

    await expect(
      vault.handlePreviewBrowserImport(
        { type: 'PREVIEW_BROWSER_IMPORT', payload: { csv } },
        webPage(),
      ),
    ).rejects.toThrow('NOT_ALLOWED');
    await expect(
      vault.handleImportBrowserCsv({ type: 'IMPORT_BROWSER_CSV', payload: { csv } }, webPage()),
    ).rejects.toThrow('NOT_ALLOWED');
    expect(await storage()).toBe(before);

    const summary = await vault.handleImportBrowserCsv(
      { type: 'IMPORT_BROWSER_CSV', payload: { csv } },
      extensionPage(),
    );
    expect(summary.added).toEqual([{ origin: A, username: 'ana' }]);
  });

  it('refuses a file larger than the limit before any handler runs', () => {
    for (const type of ['PREVIEW_BROWSER_IMPORT', 'IMPORT_BROWSER_CSV']) {
      const ok = ExtensionMessageSchema.safeParse({ type, payload: { csv: chromium() } });
      const big = ExtensionMessageSchema.safeParse({
        type,
        payload: { csv: 'x'.repeat(MAX_CSV_BYTES + 1) },
      });
      expect(ok.success).toBe(true);
      expect(big.success).toBe(false);
    }
  });
});

describe('importing a browser password file', () => {
  it('names no password in a response, a label, a log or an error', async () => {
    await save(A, 'ana', 'pw-mine');
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level),
    );

    const csv = chromium(
      [A, 'ana', 'pw-theirs'],
      [B, 'bo', 'pw-new'],
      ['ftp://x.example', 'u', 'pw-ftp'],
    );
    const preview = await vault.previewBrowserImport(csv);
    const summary = await vault.importBrowserCsv(csv);
    const errors = await Promise.all(
      [
        'url,username,pw-header\nhttps://a.example,u,pw-cell',
        `${CHROMIUM}\n,https://a.example,u,"pw-unclosed`,
      ].map((bad) =>
        vault.importBrowserCsv(bad).then(
          () => '',
          (err: Error) => err.message,
        ),
      ),
    );

    const shown = JSON.stringify([
      preview,
      summary,
      await undoAction(),
      await vault.listDivergences(),
      errors,
      logs.map((spy) => spy.mock.calls),
    ]);
    expect(errors).toHaveLength(2);
    expect(errors.every((message) => message.length > 0)).toBe(true);
    expect(shown).not.toContain('pw-');
    for (const spy of logs) spy.mockRestore();
  });

  it('adds a login the vault lacks, creating its site', async () => {
    await save(A, 'other', 'pw-other');

    const summary = await vault.importBrowserCsv(
      chromium([`${A}/login?x=1`, 'ana', 'pw-a'], [B, '', 'pw-b']),
    );

    expect(summary).toEqual({
      source: 'chromium',
      added: [
        { origin: A, username: 'ana' },
        { origin: B, username: null },
      ],
      different: [],
      unchanged: 0,
      skipped: [],
    });
    expect(await passwords(A)).toEqual(['pw-other', 'pw-a']);
    expect(await passwords(B)).toEqual(['pw-b']);
    expect(await vault.getServiceIdentity(B)).not.toBeNull();
    expect(await vault.listSavedLogins()).toHaveLength(3);
  });

  it('leaves the index as saving each login would', async () => {
    await save(A, 'ana', 'pw-old');
    await vault.deleteCredential(A, 'password', 'ana');
    const device = {
      local: await fakeBrowser.storage.local.get(null),
      session: await fakeBrowser.storage.session.get(null),
    };

    await vault.importBrowserCsv(chromium([A, 'ana', 'pw-a'], [B, '', 'pw-b']));
    const imported = (await vault.readSnapshot()).index;

    fakeBrowser.reset();
    await fakeBrowser.storage.local.set(device.local);
    await fakeBrowser.storage.session.set(device.session);
    vault = await load();
    await save(A, 'ana', 'pw-a');
    await save(B, null, 'pw-b');
    const saved = (await vault.readSnapshot()).index;

    const shape = (index: VaultIndex) => ({
      ...index,
      serviceIdentities: Object.fromEntries(
        Object.entries(index.serviceIdentities).map(([origin, meta]) => [
          origin,
          { ...meta, createdAt: 0, payloadStorageKey: '' },
        ]),
      ),
      stamps: Object.entries(index.stamps ?? {})
        .map(([key, value]) => [key, value.deleted ?? false])
        .sort(),
    });
    expect(shape(imported)).toEqual(shape(saved));
  });

  it('counts the same password as unchanged and writes nothing', async () => {
    await save(A, 'ana', 'pw-same');
    await save(B, '', 'pw-b');
    const before = await storage();
    const set = vi.spyOn(fakeBrowser.storage.local, 'set');

    const summary = await vault.importBrowserCsv(chromium([A, 'ana', 'pw-same'], [B, '', 'pw-b']));

    expect(summary).toMatchObject({ added: [], different: [], unchanged: 2 });
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
    expect(await storage()).toBe(before);
  });

  describe('another password for a saved login', () => {
    beforeEach(async () => {
      await save(A, 'ana', 'pw-mine');
      const summary = await vault.importBrowserCsv(chromium([A, 'ana', 'pw-theirs']));
      expect(summary).toMatchObject({
        added: [],
        different: [{ origin: A, username: 'ana' }],
        unchanged: 0,
      });
    });

    it('keeps the vault password and lists the file one as a difference', async () => {
      expect(await passwords(A)).toEqual(['pw-mine']);
      const list = await vault.listDivergences();
      expect(list).toMatchObject([
        {
          label: `Login for ${A} (ana)`,
          local: 'user: ana',
          other: 'user: ana',
          hasPassword: true,
        },
      ]);
      expect(await vault.revealDivergence(list[0]?.id as string)).toEqual({
        local: 'pw-mine',
        other: 'pw-theirs',
      });
    });

    it.each([
      ['local', 'pw-mine'],
      ['other', 'pw-theirs'],
    ] as const)('is settled for %s', async (use, kept) => {
      await vault.resolveDivergences(
        (await vault.listDivergences()).map((d) => d.id),
        use,
      );

      expect(await passwords(A)).toEqual([kept]);
      expect(await vault.listDivergences()).toEqual([]);
    });
  });

  it('takes the newest of several rows for one login, and lists the others', async () => {
    const summary = await vault.importBrowserCsv(
      firefox(
        [A, 'ana', 'pw-old', 1000],
        [A, 'ana', 'pw-new', 3000],
        [A, 'ana', 'pw-mid', 2000],
        [A, 'ana', 'pw-new', 3000],
        [B, 'bo', 'pw-b'],
        [B, 'bo', 'pw-b'],
      ),
    );

    expect(summary).toMatchObject({
      source: 'firefox',
      added: [
        { origin: A, username: 'ana' },
        { origin: B, username: 'bo' },
      ],
      different: [{ origin: A, username: 'ana' }],
    });
    expect(await passwords(A)).toEqual(['pw-new']);
    expect(await passwords(B)).toEqual(['pw-b']);
    expect((await otherPasswords()).sort()).toEqual(['pw-mid', 'pw-old']);
  });

  it('takes the first row when the file has no change times', async () => {
    await vault.importBrowserCsv(chromium([A, 'ana', 'pw-first'], [A, 'ana', 'pw-second']));

    expect(await passwords(A)).toEqual(['pw-first']);
    expect(await otherPasswords()).toEqual(['pw-second']);
  });

  it('brings back a deleted login, and a backup that holds the deletion keeps it', async () => {
    await save(A, 'ana', 'pw-a');
    await vault.deleteCredential(A, 'password', 'ana');
    const withDeletion = await vault.exportVaultBackup(FILE_PASS);

    const summary = await vault.importBrowserCsv(chromium([A, 'ana', 'pw-a']));
    expect(summary.added).toEqual([{ origin: A, username: 'ana' }]);
    expect(await passwords(A)).toEqual(['pw-a']);

    await vault.importBackup(withDeletion, FILE_PASS);
    expect(await passwords(A)).toEqual(['pw-a']);

    // The same through another device that restored that backup.
    const merged = await vault.exportVaultBackup(FILE_PASS);
    fakeBrowser.reset();
    vault = await load();
    await vault.restoreVaultBackup(withDeletion, FILE_PASS, PASS);
    await vault.importBackup(merged, FILE_PASS);
    expect(await passwords(A)).toEqual(['pw-a']);
  });

  it('adds nothing when the same file is imported again, and keeps one difference', async () => {
    await save(A, 'ana', 'pw-mine');
    const csv = chromium([A, 'ana', 'pw-theirs'], [B, 'bo', 'pw-b']);
    await vault.importBrowserCsv(csv);
    const once = await contents();
    const action = await undoAction();
    const set = vi.spyOn(fakeBrowser.storage.local, 'set');

    const again = await vault.importBrowserCsv(csv);

    expect(again).toEqual({
      source: 'chromium',
      added: [],
      different: [],
      unchanged: 2,
      skipped: [],
    });
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
    expect(await contents()).toEqual(once);
    expect(await vault.listDivergences()).toHaveLength(1);
    expect(await undoAction()).toEqual(action);
  });

  it('writes the whole import in one call, so a failure leaves the vault as it was', async () => {
    await save(A, 'ana', 'pw-mine');
    const csv = chromium([A, 'ana', 'pw-theirs'], [B, 'bo', 'pw-b'], [C, 'cy', 'pw-c']);
    const before = await storage();
    const set = vi
      .spyOn(fakeBrowser.storage.local, 'set')
      .mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));

    await expect(vault.importBrowserCsv(csv)).rejects.toThrow('quota');
    expect(set).toHaveBeenCalledTimes(1);
    expect(await storage()).toBe(before);

    set.mockClear();
    await vault.importBrowserCsv(csv);
    expect(set).toHaveBeenCalledTimes(1);
    set.mockRestore();
    expect(await passwords(C)).toEqual(['pw-c']);
  });

  it('keeps the undo of an earlier merge when nothing would change', async () => {
    await save(A, 'ana', 'pw-a');
    const file = await vault.exportVaultBackup(FILE_PASS);
    await newVault();
    await save(B, 'bo', 'pw-b');
    await vault.importBackup(file, FILE_PASS);
    const action = await undoAction();
    expect(action?.label).toMatch(/^Import of a backup file/);

    await vault.importBrowserCsv(chromium([A, 'ana', 'pw-a'], [B, 'bo', 'pw-b']));

    expect(await undoAction()).toEqual(action);
  });

  it('previews without writing what the import then does', async () => {
    await save(A, 'ana', 'pw-mine');
    await save(C, 'cy', 'pw-same');
    const csv = chromium(
      [A, 'ana', 'pw-theirs'],
      [B, 'bo', 'pw-new'],
      [C, 'cy', 'pw-same'],
      ['android://hash@com.example.app/', 'u', 'pw-app'],
      ['https://d.example', 'dd', ''],
    );
    const before = await storage();

    const preview = await vault.previewBrowserImport(csv);

    expect(await storage()).toBe(before);
    expect(preview).toEqual({
      source: 'chromium',
      added: [{ origin: B, username: 'bo' }],
      different: [{ origin: A, username: 'ana' }],
      unchanged: 1,
      skipped: [
        { line: 5, site: 'android://com.example.app', reason: 'not-a-website' },
        { line: 6, site: 'https://d.example', reason: 'no-password' },
      ],
    });
    expect(await vault.importBrowserCsv(csv)).toEqual(preview);
    expect(await vault.previewBrowserImport(csv)).toMatchObject({
      added: [],
      different: [],
      unchanged: 3,
    });
  });

  it('fails on a locked vault like the backup import does', async () => {
    const file = await vault.exportVaultBackup(FILE_PASS);
    await vault.lockVault();
    const csv = chromium([A, 'ana', 'pw-a']);
    const before = await storage();

    const backupError = await vault.importBackup(file, FILE_PASS).then(
      () => new Error('imported'),
      (err: Error) => err,
    );
    expect(backupError).toBeInstanceOf(vault.VaultLockedError);
    await expect(vault.importBrowserCsv(csv)).rejects.toThrow(vault.VaultLockedError);
    await expect(vault.previewBrowserImport(csv)).rejects.toThrow(vault.VaultLockedError);
    await expect(vault.importBrowserCsv(csv)).rejects.toThrow(backupError.message);

    expect(await storage()).toBe(before);
  });
});

describe('after an import', () => {
  it('undo puts the vault back as it was', async () => {
    await save(A, 'ana', 'pw-mine');
    const before = await contents();
    const keys = await storageKeys();

    await vault.importBrowserCsv(chromium([A, 'ana', 'pw-theirs'], [B, 'bo', 'pw-b']));
    expect((await undoAction())?.label).toMatch(/^Import of browser passwords: .*Login for /);
    await vault.undoLastMerge();

    expect(await contents()).toEqual(before);
    expect(await storageKeys()).toEqual(keys);
    expect(await vault.getServiceIdentity(B)).toBeNull();
    expect(await vault.listDivergences()).toEqual([]);
  });

  it('a sync with a backup taken before the import keeps the imported logins', async () => {
    await save(A, 'ana', 'pw-mine');
    const older = await vault.exportVaultBackup(FILE_PASS);
    await vault.importBrowserCsv(chromium([A, 'ana', 'pw-theirs'], [B, 'bo', 'pw-b']));

    await vault.importBackup(older, FILE_PASS);

    expect(await passwords(A)).toEqual(['pw-mine']);
    expect(await passwords(B)).toEqual(['pw-b']);
    expect(await otherPasswords()).toEqual(['pw-theirs']);
  });

  it('1,000 logins on 1,000 sites fit well within the storage quota', async () => {
    const sites = Array.from({ length: 1000 }, (_, i) => `https://site-${i}.example`);
    const first = await vault.importBrowserCsv(
      chromium(...sites.map((url, i): Row => [url, `user-${i}`, `pw-${i}`])),
    );
    expect(first.added).toHaveLength(1000);

    // Every password changed: a difference each, and an undo copy of the whole vault.
    const second = await vault.importBrowserCsv(
      chromium(...sites.map((url, i): Row => [url, `user-${i}`, `pw-${i}-changed`])),
    );
    expect(second.different).toHaveLength(1000);
    expect(await vault.hasUndoState()).toBe(true);

    const all = await fakeBrowser.storage.local.get(null);
    const bytes = Object.entries(all).reduce(
      (total, [key, value]) => total + new TextEncoder().encode(key + JSON.stringify(value)).length,
      0,
    );
    expect(bytes).toBeLessThan(10 * 1024 * 1024);
  }, 300_000);
});
