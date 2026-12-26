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

- Your personal data (name, e-mail, phone, address, birth date, national ID).
- Every saved login.
- The root secret that the fake (synthetic) values and per-site keys come from. Without
  it, the same site gets a different synthetic value the next time, so a site that knows
  an earlier fake value no longer sees the same one.
- Your rules, your Safe Mode list, the Privacy Ledger and the record of submitted fields.

## Make a backup

Dashboard, **Backup & recovery** tab, with the vault unlocked:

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
- Every site's saved logins.
- The app's fixed salt, which is needed to derive the same per-site keys again.

### What it does not contain

- The Configuration settings (auto-lock time, the toggles, the log level). After a
  restore they are at their defaults.
- The local dev log.
- Your unlock methods. Passkeys and the vault passphrase are not exported. You choose a new
  passphrase when you restore, and add a passkey again.

## Restore

Restore only works into an **empty vault**: a browser profile where this extension has no
vault yet. If a vault already exists, the restore is refused. The extension does not merge
a backup into an existing vault and does not overwrite one.

To restore into a vault that already exists, you must first remove the extension's data
and start from a fresh install. That deletes the vault, so only do it when you hold the
backup you want.

Steps:

1. Install the extension and do **not** create a new vault.
2. Open the Dashboard (gear icon in the popup) and go to **Backup & recovery**. With no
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

## Updating from a version before the data key

The vault format changed in [ADR-022](adr/ADR-022-wrapped-data-key.md) and there is no
migration. A vault created before that change does not open in the new version: the popup
and the Dashboard say so, and nothing is deleted.

1. **Before updating**, export a backup with the version you have (see above).
2. Remove the extension, then install the new version. Removing it deletes the old vault,
   your settings and the log.
3. Restore the backup as above.

If you already updated and have no backup, **do not remove the extension**. Go back to the
previous version in the same folder, export the backup, and then follow the steps.
