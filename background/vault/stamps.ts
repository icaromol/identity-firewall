// When each mergeable item was last written or deleted (ADR-024): keys, times and
// random version names, never a password or a personal data value. A login's key
// carries its username, because the username is what tells two accounts of a site
// apart. It stays after the login is deleted, encrypted, and goes into backups, so
// that another device can be told which account was deleted.

import type { Stamp, VaultIndex } from '../../shared/vault-schema';

const key = (...parts: string[]) => JSON.stringify(parts);

export const itemKey = {
  login: (origin: string, kind: string, username: string | null) =>
    key('login', origin, kind, username ?? ''),
  alias: (origin: string, field: string) => key('alias', origin, field),
  personal: (field: string) => key('personal', field),
  custom: (id: string) => key('custom', id),
  rule: (scopeOrigin: string | null, field: string) => key('rule', scopeOrigin ?? '', field),
  trust: (origin: string) => key('trust', origin),
  addy: () => key('addy'),
  identity: (origin: string) => key('identity', origin),
  /** Ledger and history of one site, or of all of them when null. */
  records: (origin: string | null) => key('records', origin ?? ''),
};

export const versionId = (itemKey: string, version: string) => `${itemKey}@${version}`;

interface Change {
  deleted?: boolean;
  /** The version written, when it came from somewhere else. */
  id?: string;
  /** The value was replaced: older copies of it must lose a later merge. */
  // A deletion does the same, so creating the item again is not a conflict.
  replaced?: boolean;
}

export function stamp(
  index: VaultIndex,
  itemKey: string,
  { deleted, replaced, id }: Change = {},
): VaultIndex {
  const previous: Stamp | undefined = index.stamps?.[itemKey];
  // Never older than what it replaces, even if the clock moved back.
  const at = Math.max(Date.now(), (previous?.at ?? 0) + 1);
  // The same value written again stays the same version.
  const kept = previous && !previous.deleted && !replaced ? previous.id : undefined;
  const version = id ?? kept ?? crypto.randomUUID();
  const next: VaultIndex = {
    ...index,
    stamps: {
      ...index.stamps,
      [itemKey]: deleted ? { at, deleted, id: version } : { at, id: version },
    },
  };
  if ((replaced || deleted) && previous?.id && !previous.deleted) {
    next.dismissed = [...new Set([...(index.dismissed ?? []), versionId(itemKey, previous.id)])];
  }
  return next;
}
