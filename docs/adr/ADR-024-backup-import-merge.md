# ADR-024: Importing a backup merges it into the existing vault

## Status

Accepted.

## Context

A backup could only be restored into an empty vault. People with two installs need to join
them, including vaults created separately, which have different root secrets and salts and so
produce different fake values and site keys for the same site.

## Decision

- **One pure function** (`background/vault/merge.ts`) joins two decrypted vaults. It has no
  storage, clock or randomness, and is idempotent. A later sync is expected to use it.
- **Times and version names, not values.** The index records when each item was written or
  deleted, and a random name for the version written. A deletion removes the other side's item
  unless that item was written after it. When a value is replaced, deleted or rejected, that
  version's name is remembered, so an older copy loses instead of coming back. Rejecting one
  version drops that one only: any other value is listed. Nothing remembered is derived from a
  password or personal data.
- **A username is remembered only as a code.** A login's key (see "An account is a username"
  below) holds `HMAC-SHA256(code key, [site, kind, username])`, never the username, so `stamps`,
  `dismissed` and backups do not keep the name of a deleted account. The code key is
  `HMAC-SHA256(root secret, "identity-firewall:login-code:v1")`; it does not give the root
  secret away.
- **Codes stay comparable between vaults.** Vaults created separately have different code keys.
  A merge keeps, in `codeKeys`, the code keys of everything merged in; backups carry them. When a
  vault holds or receives a login, its username is coded with every one of those keys, and
  whatever matches (a deletion, a rejected version) is filed under this vault's own code. A
  deletion therefore travels through a third vault that never held the account.
- **A choice is a new version.** Resolving a difference gives the chosen value a new name,
  whichever side it came from. The other device may have rejected the old name, and keeping it
  would let a later import overwrite the chosen value without asking. If two devices choose
  opposite values, the difference is listed again. A site's root that was never chosen is named
  by its salt, which is random.
- **Names are stable.** Items written before versions had names get one before the first export.
  In a file with none, they take the file's random IV, so importing it again names them the same.
- **One write for a value and its time.** Saving or deleting a login, alias or personal data
  writes the value, its stamp and the dropped differences in a single `storage.local.set`,
  holding the queues in the import's order.
- **A damaged or hostile file is refused whole**, before anything is read for writing: a site
  entry filed under another site, an origin that is not canonical, a secret or salt that is not
  32 bytes of base64, or a change time more than 24 hours ahead of this device's clock.
- **An account is a username.** A login is keyed by site, kind and username, so two usernames
  on a site are two items, both kept and never a difference. The same username with two
  passwords is one item with two values, listed like any other. A passkey is keyed by site
  alone. The popup picks which account to fill and the Dashboard deletes them one by one.
- **Both values are kept** when they differ and neither replaced the other: logins, aliases,
  personal data, rules, the addy.io account. This device's is used until the user picks. The
  alternatives live in their own encrypted blob, because they can hold passwords.
- **A site keeps its root.** The vault keeps one default secret and, per site, another root and
  salt for sites that arrived with one (`siteRoots`). A site given any synthetic value by only one
  side uses that side's root, since every fake value derives from it. Given one by both, it is a
  difference like any other. The list of those sites (`syntheticSites`) survives "delete records"
  of one site; without it, deleting the records would let an import move the value. "Delete all
  records" clears it, and the merge ignores the list of a side that has not seen that deletion, so
  an older backup cannot bring it back. It also drops the waiting differences about a site's fake
  values, here and, in a merge, those of a side that has not seen the deletion.
- **One write.** The import holds every write queue, then writes index, personal data,
  differences and all site payloads in a single `storage.local.set`. Preview writes nothing.
- Only the extension's own pages may import, list, reveal or resolve.

## Consequences

- Backups carry the change times, version names, extra roots, unresolved differences and the
  code keys of the vaults merged in.
- A code cannot be reversed, but whoever can open the vault or a backup has the key and can
  check whether a username they guess is the one behind it. That is what recognising the account
  on another device requires.
- The first export of items with no version name writes to the vault.
- A site holds one password per username and at most one passkey. A different username is a
  new account, not a difference; changing a username makes a new account and leaves the old.
- Ordering depends on device clocks. A clock more than 24 hours ahead produces files that
  other devices refuse, including for restore.
- A vault with many sites is rewritten whole on each import or resolution, within the
  browser's `storage.local` quota: over it, the write fails and nothing changes.
