// Importing the logins of a browser's password export. A password the vault holds
// is never replaced: another one waits as a difference the user settles (ADR-024).

import { type BrowserCsv, type BrowserLogin, parseBrowserCsv } from '../../shared/browserCsv';
import { base64ToBytes } from '../../shared/bytes';
import type { BrowserImportLogin, BrowserImportSummary } from '../../shared/messages';
import type { CanonicalOrigin } from '../../shared/origin';
import {
  type Conflict,
  type CredentialRecord,
  isAccount,
  type PasswordCredential,
} from '../../shared/vault-schema';
import { deriveServiceIdentityKeypair } from '../identity/derive';
import { siteSecret } from '../identity/siteRoot';
import { importLabel } from './importBackup';
import type { VaultSnapshot } from './merge';
import { readSnapshot, transformVaultWithUndo } from './snapshot';
import { adoptLogins, codeKeyOf, itemKey, stampAll } from './stamps';

interface Account {
  origin: CanonicalOrigin;
  username: string | null;
  /** Each password once, the newest first, the first row's when there are no times. */
  passwords: string[];
}

function accountsOf(logins: BrowserLogin[]): Account[] {
  const rows = new Map<string, BrowserLogin[]>();
  for (const login of logins) {
    const key = JSON.stringify([login.origin, login.username ?? '']);
    const list = rows.get(key);
    if (list) list.push(login);
    else rows.set(key, [login]);
  }
  return [...rows.values()].map((list) => {
    const [{ origin, username }] = list as [BrowserLogin];
    const newest = [...list].sort((a, b) => (b.changedAt ?? -1) - (a.changedAt ?? -1));
    return { origin, username, passwords: [...new Set(newest.map((row) => row.password))] };
  });
}

const isPassword = (credential: CredentialRecord): credential is PasswordCredential =>
  credential.kind === 'password';

/** What importing `file` makes of `snapshot`: the same snapshot when nothing changes. */
async function plan(
  snapshot: VaultSnapshot,
  { source, logins, skipped }: BrowserCsv,
): Promise<{ summary: BrowserImportSummary; next: VaultSnapshot }> {
  const at = Date.now();
  const serviceIdentities = { ...snapshot.index.serviceIdentities };
  const sitePayloads = { ...snapshot.sitePayloads };
  const conflicts = [...snapshot.conflicts];
  const added: BrowserImportLogin[] = [];
  const different: BrowserImportLogin[] = [];
  let unchanged = 0;

  for (const { origin, username, passwords } of accountsOf(logins)) {
    const saved = sitePayloads[origin]?.credentials
      .filter(isPassword)
      .find((c) => isAccount(c, 'password', username));
    const kept = saved?.password ?? (passwords[0] as string);
    if (!saved) {
      if (!serviceIdentities[origin]) {
        const own = siteSecret(snapshot.index, origin);
        const { identifierB64 } = await deriveServiceIdentityKeypair(
          own.rootSecret,
          origin,
          own.salt ?? base64ToBytes(snapshot.fixedAppSaltB64),
        );
        serviceIdentities[origin] = {
          origin,
          identifierB64,
          createdAt: at,
          credentialKinds: [],
          aliasCount: 0,
          history: [],
          payloadStorageKey: crypto.randomUUID(),
        };
      }
      const site = sitePayloads[origin] ?? { origin, credentials: [], aliases: [] };
      const credential: PasswordCredential = { kind: 'password', username, password: kept };
      sitePayloads[origin] = { ...site, credentials: [...site.credentials, credential] };
      added.push({ origin, username });
    }

    const waiting = (password: string) =>
      conflicts.some(
        ({ item }) =>
          item.type === 'login' &&
          item.origin === origin &&
          isPassword(item.value) &&
          isAccount(item.value, 'password', username) &&
          item.value.password === password,
      );
    const others = passwords.filter((password) => password !== kept && !waiting(password));
    for (const password of others) {
      const conflict: Conflict = {
        at,
        versions: [crypto.randomUUID()],
        item: { type: 'login', origin, value: { kind: 'password', username, password } },
      };
      conflicts.push(conflict);
    }
    if (others.length > 0) different.push({ origin, username });
    else if (saved) unchanged += 1;
  }

  const summary = { source, added, different, unchanged, skipped };
  if (added.length === 0 && different.length === 0) return { summary, next: snapshot };

  const codeKey = codeKeyOf(snapshot.index);
  // The same index state as saving each added login on its own.
  let index = adoptLogins(
    { ...snapshot.index, serviceIdentities },
    added.map(({ origin, username }) => ({ origin, kind: 'password', username })),
    codeKey,
    [...(snapshot.index.codeKeys ?? [])],
  );
  index = stampAll(
    index,
    added.map(({ origin, username }) => itemKey.login(codeKey, origin, 'password', username)),
  );
  return { summary, next: { ...snapshot, index, sitePayloads, conflicts } };
}

export async function previewBrowserImport(csv: string): Promise<BrowserImportSummary> {
  const file = parseBrowserCsv(csv);
  return (await plan(await readSnapshot(), file)).summary;
}

export async function importBrowserCsv(csv: string): Promise<BrowserImportSummary> {
  const file = parseBrowserCsv(csv);
  let summary: BrowserImportSummary | undefined;
  await transformVaultWithUndo(
    async (snapshot) => {
      const result = await plan(snapshot, file);
      summary = result.summary;
      return result.next;
    },
    (changes) => importLabel('browser passwords', changes),
  );
  return summary as BrowserImportSummary;
}
