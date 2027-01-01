# ADR-038: Importing passwords from a browser's export file

## Status

Accepted. Extends [ADR-024](ADR-024-backup-import-merge.md) and
[ADR-028](ADR-028-undo-last-merge.md).

## Context

A new vault starts with no logins, while the passwords the user already has live in the browser's
own password manager. An extension cannot read that store: the browser gives extensions no
interface to it, and the store is encrypted with a key that belongs to the browser and the
operating system. The one way out the browsers offer is the export the user starts in the
browser's own settings: a CSV file that holds every password in plain text.

## Decision

- **The user exports the file; the extension only reads it.** The Dashboard's Backup tab has a
  file chooser. The file is read inside the extension's own page, sent to the background in an
  extension message and kept in memory until the user confirms, cancels or the vault locks. It is
  never stored, and nothing is sent to any server ([ADR-001](ADR-001-local-first.md),
  [ADR-007](ADR-007-no-server-dependency.md)). The extension cannot delete the file; after an
  import the screen tells the user to delete it and to empty the recycle bin.
- **Two formats, told apart by their header.** The file needs the columns `url`, `username` and
  `password`. A `guid` or `timePasswordChanged` column marks a Firefox export; any other file with
  those three columns is read as the export of Chrome, Edge or Brave. Nothing else is claimed: a
  file from any other tool is read only if it has those columns, and it has not been tried.
- **Passwords only.** Addresses, payment and autofill data, passkeys and bookmarks are not in the
  file. The file of Chrome, Edge and Brave can hold the notes saved with the passwords (its `note`
  column); they are not imported, and the screen says so before asking to delete the file. Only `http:` and `https:` sites are logins the extension can
  fill; a row with another scheme (`android://`, for an app) is skipped, as is a row with no
  password, with an address that cannot be read, or with a different number of cells than the
  header.
- **A preview first.** Choosing the file writes nothing. It shows how many logins are new,
  different, already saved and skipped, and names the site and username of each new or different
  login and the row number and reason of each skipped row. Nothing in the preview, a label, the log or
  an error holds a password.
- **The vault's password wins.** A login the vault has (same site, same username) keeps its
  password. A different password in the file is not written over it: it is stored as a difference,
  listed under **Resolve differences** like the ones a backup import leaves
  ([ADR-024](ADR-024-backup-import-merge.md)), and the user picks one there. The same password is
  counted as already saved and changes nothing. A login the vault lacks is added, and its site gets
  a service identity like a saved login would. When the file holds several rows for one login, the
  most recently changed one (Firefox's `timePasswordChanged`) is taken, the first one when there are
  no times, and the other passwords become differences.
- **One write, with undo.** The whole import is one `storage.local.set` through the same path as a
  backup merge, so it applies completely or not at all, and it keeps the previous vault for
  **Undo last merge** ([ADR-028](ADR-028-undo-last-merge.md)). An import that would change nothing
  writes nothing and leaves the earlier undo in place.
- **Limits.** A file over 5 MiB or with more than 10,000 rows is refused before anything is read
  into the vault, and so is a file that is not UTF-8 text, is not valid CSV or lacks the three
  columns.

## Consequences

- The user has to export and delete a file of plain-text passwords: the extension cannot make that
  file safer, only say so.
- A difference settled by keeping the vault's value is not remembered: the import gives each
  difference a new name and does not look at the ones already settled, so importing the same file
  again lists that difference again. Importing the same file twice before settling adds nothing:
  the difference already waiting is not listed twice.
- A login the user deleted is brought back if the file still holds it, and a backup that holds the
  deletion does not remove it again ([ADR-024](ADR-024-backup-import-merge.md)).
- The copy kept for undo holds the passwords of the vault as before the import, as it does after
  a backup merge.
- The import works only for the formats above. A browser that changes its export columns needs a
  change here.
