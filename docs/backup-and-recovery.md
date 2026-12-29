# Backup and recovery

The vault exists only in your browser profile. There is no server copy, so a backup file
is the only way to get it back.

## What you lose without a backup

If any of these happens and you have no backup, the vault and everything in it is gone:

- You forget the vault passphrase and have no passkey registered. Nothing can recover it
  for you.
- You uninstall the extension or clear its data. A browser removes an extension's stored
  data when the extension is removed.
- You lose or reset the browser profile or the computer.

What goes with it:

- Your personal data (name, e-mail, phone, address, birth date, national ID) and your
  identities, the sets of made-up data you created.
- Every saved login.
- The root secret that the generated values and per-site keys come from. Without
  it, the same site gets a different generated value the next time, so a site that knows
  an earlier generated value no longer sees the same one.
- Your rules, your Safe Mode list, the Privacy Ledger and the record of submitted fields.

## Make a backup

Dashboard, **Backup** tab, with the vault unlocked:

1. Type a backup passphrase of at least 12 characters. It can differ from your vault
   passphrase, and it is the only thing that opens the file.
2. Press **Download backup**. The browser downloads a JSON file.

The file is encrypted with a key derived from the backup passphrase (Argon2id), and a
fresh random salt is used for every export. The extension never sends it anywhere. Keep
the file somewhere you control, and keep the passphrase apart from it. If you lose the
backup passphrase, the file cannot be opened.

A backup is only a snapshot. Make a new one after you add logins or change your data.
The extension does not make backups on its own.

### What a backup contains

- The vault index: root secret, per-site identity metadata, rules, Safe Mode sites,
  the Privacy Ledger and the record of submitted fields.
- Your personal data.
- Every site's saved logins and e-mail aliases.
- Your alias service connection (addy.io or SimpleLogin), **including the API key**. It goes inside the encrypted part of the
  file: whoever has the file and the backup passphrase has the key. If that may have happened,
  revoke the key on that service.
- What a later import needs: when each item was changed or deleted (never the deleted value),
  the secret of sites that came from another vault, and the differences you have not resolved.
- The app's fixed salt, which is needed to derive the same per-site keys again.

### What it does not contain

- The Settings tab's settings (auto-lock time, the toggles, the log level). After a
  restore they are at their defaults.
- The local dev log.
- Your unlock methods. Passkeys and the vault passphrase are not exported. You choose a new
  passphrase when you restore, and add a passkey again. The passphrase hint is not exported
  either, and a restore removes it.

## Restore

Restore is for an **empty vault**: a browser profile where this extension has no vault yet.
It never overwrites one. With a vault already there, use [Import](#import-into-an-existing-vault).

Steps:

1. Install the extension and do **not** create a new vault.
2. Open the Dashboard (gear icon in the popup) and go to **Backup**. With no
   vault, the tab shows **Restore from backup**.
3. Choose the backup file and type the backup passphrase.
4. Type a new vault passphrase of at least 12 characters and press **Restore + new
   Passphrase**.
5. The vault is restored and unlocked. The tab then offers **Turn on Windows Hello /
   passkey**.

Nothing is written unless the passphrase is right and the file passes validation. A wrong
passphrase or a damaged file fails without changing anything.

After a restore, the same sites get the same synthetic values and the same per-site keys,
because the root secret and the salt are restored with the vault.

Passkeys do not work in the Firefox build, so there is no passkey offer there.

## Import into an existing vault

Importing joins a backup file with the vault you have. The two may have been created
separately. The decision is [ADR-024](adr/ADR-024-backup-import-merge.md).

1. Dashboard, **Backup**, **Import a backup into this vault**, with the vault
   unlocked.
2. Choose the file, type **its** backup passphrase and press **Preview import**.
3. Read the list of what would be added, changed, removed and left to resolve. Nothing is saved
   yet.
4. Press **Import**, or **Cancel**.

A wrong passphrase or a damaged file changes nothing. The result is written in one step: if
that step fails, the vault stays as it was.

A file that decrypts but does not make sense (a site entry under another site's address, a
broken secret, a change dated more than 24 hours ahead of this device's clock) is refused
whole. The same applies to restore. If the message mentions the date, check the clock of this
device first.

What happens to the data:

- Logins, aliases, rules, Safe Mode sites, personal data, ledger and history of both are kept.
  Importing the same file again adds nothing.
- **Deletions carry over.** A login, rule, Safe Mode site, personal data field or site record
  deleted in one vault is removed from the other, unless it was changed there after the
  deletion. This applies to vaults created separately too, so read the preview.
- **Identities are joined by their id.** An identity in both vaults that changed on one side
  takes that change; one changed on both is a difference to resolve; one deleted in either vault
  stays deleted, unless it was changed in the other after the deletion: then it comes back, with
  no difference to resolve. Each device keeps its own default identity.
- **A site keeps the generated values it was given.** A site that only the other vault had sent any
  keeps receiving those.
- Your vault passphrase, passkeys and settings stay as they are.

### Resolve differences

When the two hold different values for the same thing (the password of one username on a site, the alias of a site, a personal
data field, a rule, an identity, the generated values of a site both had sent some, the alias service account), both are
kept and **this device's is used**. The **Resolve differences** tab, shown while something differs, lists them: choose one by
one or all at once. Passwords are shown only when you press **Show passwords**. The value you
leave out is discarded; a different value arriving later is listed again. When two files gave
different values for the same thing, taking all of the other ones uses one and leaves the next
listed. An alias left out is not deleted on the alias service.

### Undo last merge

Before an import or a resolution writes, the vault keeps its previous state, encrypted, on this
device ([ADR-028](adr/ADR-028-undo-last-merge.md)). Only the latest one is kept: the next import
or resolution replaces it. One that changes nothing leaves the previous state in place. **Undo last
merge**, under **Import a backup into this vault**, shows which action it will undo and when it was
done, asks you to confirm and puts that state back in one step. **Everything changed since the merge is
lost**, including logins, personal data and records saved afterwards. A site created by the merge
is removed again. Undoing keeps nothing: it cannot be undone itself.

The kept state is discarded when you delete all records or the records of one site, delete a
login or a custom field, clear a personal data field, disconnect the alias service or switch to the other one, or disable an alias, so
undoing never brings back what you deleted or turned off. It also disappears when you remove the
extension. A value that undo brought back, if it differs from the one in a file you import later,
is listed under **Resolve differences** instead of being replaced.

## Updating from an earlier version

The vault and backup formats have changed, first with the
[data key](adr/ADR-022-wrapped-data-key.md) and then with the rename to FormMask, which changed
the labels the keys are derived from. There is no migration. A vault created before these changes
does not open in this version: the popup and the Dashboard say so, and nothing is deleted. A
backup file made before the rename is refused by restore and import as incompatible.

That data opens only in the version that wrote it, so what you want to keep has to be copied by
hand:

1. **Do not remove the extension.** If you already updated, go back to the previous version in the
   same folder.
2. Copy what you need: your personal data from the Dashboard, and each saved login from the popup,
   on its site.
3. Remove the extension, then install the new version and create a new vault. Removing it deletes
   the old vault, your settings and the log.

The new vault has a new root secret, so sites get different generated values than before.
