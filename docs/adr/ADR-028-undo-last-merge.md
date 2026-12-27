# ADR-028: Undo the last merge

## Status

Accepted. Extends [ADR-024](ADR-024-backup-import-merge.md).

## Context

An import or a resolution rewrites the whole vault. A wrong file or a wrong choice could only
be repaired by hand or from an older backup.

## Decision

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
  field, a personal data field or the addy.io connection removes the blob, so undoing never
  brings back deleted data (principle 4 and the deletion promises in `PRIVACY.md`).
- Only the extension's own pages may ask for or perform an undo.

## Consequences

- The vault holds a second encrypted copy of itself after a merge, within the `storage.local`
  quota; a vault too large to hold two copies fails the merge and changes nothing.
- The copy holds passwords, so it is decrypted only to undo and is not in backup files.
- Undo is not itself undoable.
