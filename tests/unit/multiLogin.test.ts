// Several password accounts per site (ADR-024).

import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { normalizeOrigin } from '../../shared/origin';
import { SitePayloadSchema } from '../../shared/vault-schema';

const PASS = 'correct horse battery staple';
const FILE_PASS = 'backup-passphrase-1234';
const SITE = normalizeOrigin('https://both.example');

const account = (username: string | null, password: string) =>
  ({ kind: 'password', username, password }) as const;
const passkey = { kind: 'passkey', rpId: 'both.example', credentialId: 'abc' } as const;

async function load() {
  vi.resetModules();
  return {
    ...(await import('../../background/vault/setup')),
    ...(await import('../../background/vault/export')),
    ...(await import('../../background/vault/importBackup')),
    ...(await import('../../background/vault/credentials/storage')),
  };
}

let vault: Awaited<ReturnType<typeof load>>;

async function newVault() {
  fakeBrowser.reset();
  vault = await load();
  await vault.createRootIdentity(PASS);
}

const saved = async () =>
  (await vault.getCredentials(SITE)).map((c) =>
    c.kind === 'password' ? `${c.username}:${c.password}` : c.kind,
  );

describe('accounts of one site', () => {
  beforeEach(newVault);

  it('adds an account for a different username and replaces the same one', async () => {
    await vault.saveCredential(SITE, account('alice', 'a1'));
    await vault.saveCredential(SITE, account('bob', 'b1'));
    await vault.saveCredential(SITE, account('alice', 'a2'));
    await vault.saveCredential(SITE, passkey);

    expect((await saved()).sort()).toEqual(['alice:a2', 'bob:b1', 'passkey']);
  });

  it('lists every account and deletes them one by one', async () => {
    await vault.saveCredential(SITE, account('alice', 'a1'));
    await vault.saveCredential(SITE, account('bob', 'b1'));
    await vault.saveCredential(SITE, account(null, 'n1'));

    expect((await vault.listSavedLogins()).map((l) => l.username).sort()).toEqual([
      'alice',
      'bob',
      null,
    ]);

    await vault.deleteCredential(SITE, 'password', 'alice');
    expect((await saved()).sort()).toEqual(['bob:b1', 'null:n1']);

    await vault.deleteCredential(SITE, 'password', null);
    expect(await saved()).toEqual(['bob:b1']);
  });

  it('only refuses a repeated username or a second passkey', () => {
    const payload = (credentials: unknown[]) =>
      SitePayloadSchema.safeParse({ origin: SITE, credentials, aliases: [] }).success;

    expect(payload([account('alice', '1'), account('bob', '2'), passkey])).toBe(true);
    expect(payload([account('alice', '1'), account('alice', '2')])).toBe(false);
    expect(payload([passkey, { ...passkey, credentialId: 'other' }])).toBe(false);
  });
});

describe('merging accounts', () => {
  beforeEach(newVault);

  async function importFrom(seed: () => Promise<unknown>) {
    await seed();
    const file = await vault.exportVaultBackup(FILE_PASS);
    await newVault();
    return file;
  }

  it('keeps both accounts of different usernames, with nothing to resolve', async () => {
    const file = await importFrom(() => vault.saveCredential(SITE, account('alice', 'a1')));
    await vault.saveCredential(SITE, account('bob', 'b1'));

    await vault.importBackup(file, FILE_PASS);

    expect((await saved()).sort()).toEqual(['alice:a1', 'bob:b1']);
    expect(await vault.listDivergences()).toEqual([]);
  });

  it('lists the same username with another password as a difference', async () => {
    const file = await importFrom(() => vault.saveCredential(SITE, account('alice', 'theirs')));
    await vault.saveCredential(SITE, account('alice', 'mine'));
    await vault.saveCredential(SITE, account('bob', 'b1'));

    await vault.importBackup(file, FILE_PASS);

    expect((await saved()).sort()).toEqual(['alice:mine', 'bob:b1']);
    const [difference, ...rest] = await vault.listDivergences();
    expect(rest).toEqual([]);
    expect(difference?.label).toContain('alice');
    expect(difference?.hasPassword).toBe(true);

    await vault.resolveDivergences([difference?.id as string], 'other');
    expect((await saved()).sort()).toEqual(['alice:theirs', 'bob:b1']);
  });
});

describe('the popup picks the account to fill', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    setActivePinia(createPinia());
  });

  it('previews and fills the chosen account', async () => {
    const { useSavedCredentialsStore } = await import('../../stores/savedCredentials.store');
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValueOnce([
      { id: 7, url: 'https://both.example/login' },
    ] as never);
    const send = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockResolvedValueOnce({
        ok: true,
        data: [account('alice', 'a1'), passkey, account('bob', 'b1')],
      } as never)
      .mockResolvedValue({ ok: true, data: [] } as never);

    const store = useSavedCredentialsStore();
    await store.fetchCredentials();
    expect(store.passwords.map((p) => p.username)).toEqual(['alice', 'bob']);
    expect(store.shown).toEqual([account('alice', 'a1'), passkey]);

    await store.select(1);
    expect(send).toHaveBeenLastCalledWith({
      type: 'PREVIEW_CREDENTIAL_FILL',
      payload: { origin: 'https://both.example', username: 'bob' },
    });
    expect(store.shown).toEqual([account('bob', 'b1'), passkey]);
  });
});
