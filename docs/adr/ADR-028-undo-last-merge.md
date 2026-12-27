# ADR-028: Undo the last merge

## Status

Accepted. Extends [ADR-024](ADR-024-backup-import-merge.md).

## Context

An import or a resolution rewrites the whole vault. A wrong file or a wrong choice could only
be repaired by hand or from an older backup.

## Decision

- **A change that changes nothing keeps what was there.** An import or resolution that adds,
  changes and removes nothing and leaves the same number of differences does not replace the
  kept state: undo still reverts the last action that did something.
- **The screen names the action.** The blob also holds a short description of what was done (an
  import and its first changes, or which differences were settled and how) and when. The
  Dashboard shows it beside **Undo last merge** and repeats it in the confirmation. It can name
  sites and usernames, and lives and dies with the blob.
- **Keep the state before the write.** An import and a resolution (one or all) store the
  complete previous vault (index, personal data, site payloads, differences) as one blob,
  `if_vault_undo_v1`, encrypted with the vault data key like the other tiers. Only the latest
  is kept: the next merge replaces it.
- **One write.** The blob is written in the same `storage.local.set` as the new vault. Undo
  writes the old tiers in one `set`, then removes the undo blob and the payloads of sites the
  merge had added.
- **Confirmation says what is lost.** The Dashboard asks before undoing and says that
  everything changed since the merge is lost. There is no partial undo.
- **Deleting discards it.** Deleting all records or one site's records, a login, a custom
  field, a personal data field or the addy.io connection, and disabling an alias, removes the
  blob, so undoing never brings back deleted data or fills an alias that no longer receives mail
  (principle 4 and the deletion promises in `PRIVACY.md`). The blob is removed before the deletion
  is written, under the same write queues: a worker stopped in between leaves the data in place.
- **A restored value is a new version.** Every value that undo changes or brings back gets a new
  version name ([ADR-024](ADR-024-backup-import-merge.md)). Another device may already have
  rejected the old name; with it, the next import would replace the restored value without
  asking. A different value arriving later is listed as a difference. A difference that undo
  brings back gets a new name too, or the next import would drop it.
- Only the extension's own pages may ask for or perform an undo.

## Consequences

- The vault holds a second encrypted copy of itself after a merge, within the `storage.local`
  quota; a vault too large to hold two copies fails the merge and changes nothing.
- The copy holds passwords, so it is decrypted only to undo and is not in backup files.
- Undo is not itself undoable.
