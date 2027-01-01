// When each mergeable item was last written or deleted (ADR-024): keys, times and
// random version names, never a username, password or personal data value. Two
// accounts of a site are told apart by a keyed code of the username, which stays
// after the login is deleted and goes into backups. Each vault codes with a key of
// its own; the keys of the vaults merged into it are kept, so their codes can be
// recognised.

import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base64ToBytes, bytesToBase64 } from '../../shared/bytes';
import type { Stamp, VaultIndex } from '../../shared/vault-schema';

const key = (...parts: string[]) => JSON.stringify(parts);

const code = (keyBytes: Uint8Array, text: string) =>
  bytesToBase64(hmac(sha256, keyBytes, new TextEncoder().encode(text)));

/** This vault's key for username codes. It does not give the root secret away. */
export const codeKeyOf = (index: VaultIndex) =>
  code(base64ToBytes(index.rootIdentity.rootSecretB64), 'formmask:login-code:v1');

export const itemKey = {
  login: (codeKey: string, origin: string, kind: string, username: string | null) =>
    key(
      'login',
      origin,
      kind,
      // Site and kind are in the code: one username does not look alike across sites.
      code(base64ToBytes(codeKey), key(origin, kind, username ?? '')),
    ),
  alias: (origin: string, field: string) => key('alias', origin, field),
  personal: (field: string) => key('personal', field),
  custom: (id: string) => key('custom', id),
  persona: (id: string) => key('persona', id),
  rule: (scopeOrigin: string | null, field: string) => key('rule', scopeOrigin ?? '', field),
  trust: (origin: string) => key('trust', origin),
  aliasProvider: () => key('aliasProvider'),
  identity: (origin: string) => key('identity', origin),
  /** Ledger and history of one site, or of all of them when null. */
  records: (origin: string | null) => key('records', origin ?? ''),
};

export const versionId = (itemKey: string, version: string) => `${itemKey}@${version}`;

export interface Login {
  origin: string;
  kind: string;
  username: string | null;
}

/**
 * Files what another vault's key coded for these logins under `own`, so that its
 * deletions and rejected versions apply to them.
 */
export function adoptLogins(
  index: VaultIndex,
  logins: Login[],
  own: string,
  others: string[],
): VaultIndex {
  const moved = new Map<string, string>();
  for (const { origin, kind, username } of logins) {
    const to = itemKey.login(own, origin, kind, username);
    for (const other of others) moved.set(itemKey.login(other, origin, kind, username), to);
  }
  if (moved.size === 0) return index;

  const stamps: Record<string, Stamp> = {};
  for (const [from, value] of Object.entries(index.stamps ?? {})) {
    const to = moved.get(from) ?? from;
    if (!stamps[to] || value.at > stamps[to].at) stamps[to] = value;
  }
  const dismissed = (index.dismissed ?? []).map((entry) => {
    const cut = entry.lastIndexOf('@');
    const to = moved.get(entry.slice(0, cut));
    return to ? `${to}${entry.slice(cut)}` : entry;
  });
  return { ...index, stamps, dismissed };
}

interface Change {
  deleted?: boolean;
  /** The version written, when it came from somewhere else. */
  id?: string;
  /** The value was replaced: older copies of it must lose a later merge. */
  // A deletion does the same, so creating the item again is not a conflict.
  replaced?: boolean;
}

function nextStamp(previous: Stamp | undefined, { deleted, replaced, id }: Change): Stamp {
  // Never older than what it replaces, even if the clock moved back.
  const at = Math.max(Date.now(), (previous?.at ?? 0) + 1);
  // The same value written again stays the same version.
  const kept = previous && !previous.deleted && !replaced ? previous.id : undefined;
  const version = id ?? kept ?? crypto.randomUUID();
  return deleted ? { at, deleted, id: version } : { at, id: version };
}

export function stamp(index: VaultIndex, itemKey: string, change: Change = {}): VaultIndex {
  const previous: Stamp | undefined = index.stamps?.[itemKey];
  const next: VaultIndex = {
    ...index,
    stamps: { ...index.stamps, [itemKey]: nextStamp(previous, change) },
  };
  if ((change.replaced || change.deleted) && previous?.id && !previous.deleted) {
    next.dismissed = [...new Set([...(index.dismissed ?? []), versionId(itemKey, previous.id)])];
  }
  return next;
}

/** `stamp` without a change, for many items at once: the index is copied only once. */
export function stampAll(index: VaultIndex, itemKeys: string[]): VaultIndex {
  if (itemKeys.length === 0) return index;
  const stamps = { ...index.stamps };
  for (const itemKey of itemKeys) stamps[itemKey] = nextStamp(stamps[itemKey], {});
  return { ...index, stamps };
}
