# Privacy

FormMask runs entirely inside your browser. The extension uses no server of the project, needs no
account with it, and sends it nothing. This page says what the extension stores, where, and what
leaves your device. It describes the code in this repository; if you change the code, check
it yourself.

It protects your identity data from the forms you fill, not your network traffic. See
[Limitations](docs/limitations.md).

## Limited Use

The use of information received from Google APIs will adhere to the Chrome Web Store User
Data Policy, including the Limited Use requirements.

In plain terms: the data the extension handles is used only to provide its single purpose,
choosing what each website's forms receive from you. It is not sold, not transferred to
anyone, not used for advertising or to determine creditworthiness or for lending, and no
person reads it: the project receives none of it. The only exception is the alias service
you choose, addy.io or SimpleLogin, if you connect your own account (see below).

## First run

Before you can create a vault, or restore one from a backup, the extension shows a
statement in plain words: what it stores, that it stays on your device, and what goes to
an alias service if you connect an account. On the Dashboard, a button, **I have read and accept**, is the only
way forward, and the extension refuses to create or restore a vault until you press it. The
answer is stored in the settings below. Removing the extension removes it, and a new
install asks again. Until you accept, the content script still looks at the structure of
forms (see below): the list of sites with forms, and the structure of those forms, are held
in memory until the browser closes. Submitted logins and submitted fields are not kept
before you accept, and nothing is sent.

## What leaves your device

**The project receives nothing from the extension.** The extension has no telemetry, no analytics, no crash reports,
no update check of its own and no remote configuration. The Safe Mode site list is built
into the extension and is not downloaded.

The extension makes **no network requests unless you connect an addy.io or SimpleLogin
account** for e-mail aliases. After that, it talks only to the host of the service you
connected: `https://app.addy.io` or `https://app.simplelogin.io`. Each host is an optional
permission that the browser asks you to grant when you press **Authorise access**, and only
one service is connected at a time; connecting one gives up the other's permission. The optional
permissions for the alias APIs never cover all sites, and a self-hosted server is not supported.
Separately, the extension's content script has access to every `http` and `https` page, to detect
and fill forms.

Data leaves your device only in these ways, all started by you or by the page you are on:

- **What a site receives.** When the extension fills a form, the page can read the values it
  wrote, the same as if you had typed them. That is the point of the extension, and it is
  why you choose per field what to send. A page's scripts can also read what you type.
- **E-mail aliases (optional).** If you connect your own account at
  [addy.io](https://addy.io/privacy/) or [SimpleLogin](https://simplelogin.io/privacy/), that
  service receives your API key with each request, and the address of a site when you create
  an alias for it: it is saved as the alias's description or note
  (`FormMask: https://site.example`). It never sends your vault, your real e-mail or
  any other personal data. The service forwards the mail, so it handles those messages under
  its own policy.
  - **addy.io:** the extension also reads your account's username, plan and domains,
    searches your aliases for that description, and reads or disables an alias it made. New
    aliases use your username subdomain (`x@you.anonaddy.me`), so sites that compare
    addresses can tell they belong to the same person.
  - **SimpleLogin:** the extension also reads whether your account is premium (the reply
    also carries your account's name and e-mail; the extension discards them and keeps only
    the plan), searches your aliases for that note, and reads or toggles an alias it made.
    New aliases use the domain set in your SimpleLogin account.
- **Backup file.** When you press Download backup, the browser saves an encrypted file where
  you tell it to. What you do with that file is up to you. See
  [Backup and recovery](docs/backup-and-recovery.md).
- **Log file.** The Settings tab can download the local dev log, after you confirm
  your passphrase or passkey. The file is not encrypted.
- **Clipboard.** The Copy button on a generated password puts it on the system clipboard.
- **Passkey.** If you unlock with a passkey, the browser and your operating system or
  password manager handle it, as with any passkey. Nothing about it is sent to the project.

## What is stored, and where

### Encrypted: the vault (`storage.local`)

Kept in the browser's local extension storage and encrypted with AES-GCM under a key from
a random data key. That key is stored only encrypted, once under your passphrase and once
under each passkey you add. Three parts, each encrypted separately:

- **Index:** the root secret, the list of sites that have an identity, your rules, the Safe
  Mode sites you chose, the API key and plan of the alias service you connected, and for addy.io your subdomain, the Privacy Ledger (per site: which fields were sent with which
  answer, which were denied, the labels of the custom fields that were sent, never their
  values, and when) and the record of submitted fields (labels and the
  kind of data, such as e-mail or phone, never values, at most 500 per site; see
  [ADR-021](docs/adr/ADR-021-submission-history-labels-only.md)). "Record which fields are
  sent" is on by default and covers **every site** where you send a form, including what you
  typed by hand: on a site the extension never filled, only the fields recognized as personal
  data are recorded.
- **Personal data:** your profile, as you entered it: first and last name, birth date,
  national ID, gender, e-mail, phone, website, street, number, complement, city, state,
  postal code, country, company and job title, and the custom fields you added (a label and
  a value each).
- **Your identities:** sets of made-up data for a country (first and last name, birth date,
  e-mail on example.com, phone, address, company and, for Brazil, a test CPF), each with a name
  you gave it, and which one is the default. The values are made by the extension, once, from
  your browser's random number generator, and stay the same until you generate them again.
  The extension makes them up, but a Brazilian phone number may belong to someone and the test
  CPF may coincide with a real person's. They are kept here with the rest, and in backup files. The
  Privacy Ledger records only the id and the name of the identity a site was given, never its
  values.
- **Your default behaviour:** which answer the popup preselects for a field no rule
  answers (Alias and generated, ID, Real, Ask or Nothing). It only preselects; nothing is filled until
  you press the fill button.
- **One block per site:** that site's saved logins (one or more accounts, each a username and password) and its e-mail
  alias.

### Not encrypted (`storage.local`)

These are stored in plain form because the vault cannot be opened without them or because
they are not secret:

- The app's fixed salt and the keyring: the passphrase key-derivation parameters, the
  wrapped copies of the data key, and each passkey's credential ID (not the passkey itself).
- **The passphrase hint**, only if you write one. It is read while the vault is locked, so anyone
  using the browser profile can read it. It is not part of backups.
- **Settings:** auto-lock time, "Fill real data automatically", "Record
  which fields are sent", the log level and whether you accepted the first-run statement.
- **Theme:** the light or dark choice, kept in the extension pages' `localStorage`.
- **The local dev log.** It is off by default: nothing is recorded until you set it to Info
  or Debug in Settings. When on, it keeps the last 500
  entries. Entries hold things like site origins, how many forms were found, field types,
  and which answer a rule picked, plus error details. They are not meant to hold your
  personal values or passwords. They do reveal which sites you visited that had forms, to
  anyone who can read your browser profile. Setting the level back to Off stops new entries, and Clear logs
  deletes what is stored. Reading and clearing it in the extension needs the vault to be
  unlocked, but that does not encrypt the data on disk.

### In memory (`storage.session`)

The browser keeps this only while it is running and clears it when it closes:

- The key that unlocks the vault, while it is unlocked, until it locks.
- The list of sites on which forms were found this session, with each form's structure:
  field names, ids, types and labels. Not their values.
- A login captured on submit, including the password in plain text, until it is saved (by you or
  by the notice on the page, after a few seconds) or discarded (or until the browser closes).
- The address of an e-mail alias just made, so that discarding that sign-up can disable it.
- Submitted-field records, when the vault was locked and they are waiting to be written.
- The site and time of each submit whose record was written to the vault, so that Discard knows
  whether there is something left to remove.

## What the extension reads from pages

A content script runs on every `http` and `https` page. It reads:

- The structure of each form: field types, names, ids, autocomplete hints and visible
  labels. Labels are untrusted page text and are cleaned of e-mail addresses and long
  numbers before they are recorded.
- On submit, only for the submitted-field record: the label of each field that carries
  data, its kind of personal data if recognized, and whether the extension filled it. This
  happens for what you type by hand too. The values are not sent.
- On submit of a form that has a password field: the typed values, to offer to save a login, and
  the labels of its password fields, to tell a new password from the current one.
  They go to the extension's own background process, not to the page or the network.
- When the page changes, and when you click the button beside a field or above a form: the same structure,
  again, so forms added later get their buttons. No values.

Once a vault exists, it also draws a small button beside each field it recognizes, inside a
closed shadow root the page cannot read. The page can see that the button is there, and so
that the extension is installed and which of its fields it recognized. The buttons and their
menus are the same whatever you have saved. The menu names the data it would fill and never holds
a value. It offers only an alias, a generated value or an identity's made-up values: the one you choose is sent by the extension's
background process to that tab only after it checks the tab's address, and written only into that
field. No button in the page writes real data, and the background process refuses such a request;
a real value you ask for is written from the toolbar button's popup. The automatic fill is apart
from this: with "Fill real data automatically" on (off by default), it writes real values as the
page loads.

A password field in a form gets a button too, which only generates a random password and writes it
there and into the confirmation. After a login is sent, a notice in the corner of the page, also in
a closed shadow root, names the site and offers Save and Discard; it holds no username or password.

It also draws a "Fill with FormMask" button above each such form. One click on it writes, into
the form's visible fields, the generated values, aliases and identity values your rules and your default behaviour would
preselect in the popup. A field whose answer is real data is left empty. With "Always ask" and no
identity known for the site, it first asks which identity, with a picker whose size does not
depend on how many identities you have, and the names are drawn only inside the closed shadow
root, so the page cannot read them. The
extension then lists in the page which field labels it filled, which failed, which were left for
you to fill from the toolbar button and which required fields you must fill by hand. No value is
in that list, and the Privacy Ledger records the fill like any other.

It writes into the form fields only the values you approved, or that your rules and
settings allow.

## What the extension does not store

- No browsing history beyond what is listed above (sites with forms, sites with an
  identity, the ledger, the submitted-field record, and the dev log).
- No values from fields it does not manage.
- No account, e-mail address or identifier of yours on any server.

## Deleting your data

Removing the extension removes its stored data from your browser. Within the extension,
you can clear the dev log and change your personal data and rules. In the Dashboard, with
the vault unlocked, you can delete the records of one site or of all sites (the Privacy
Ledger and the record of submitted fields) and any saved login. Switching the record of
submitted fields off stops new entries but does not remove old ones.

Aliases are disabled from the Dashboard and deleted on the alias service's site; deleting
records does not touch them. **Disconnect** (addy.io or SimpleLogin) in Settings removes the
stored key and the permission. Backup files made while connected still hold the key.

Deleting is local. A site keeps what it already received. The dev log is cleared
separately, and the list of sites that have an identity is not removed. Deleting all records
also clears the list of sites that were given generated values and deletes your identities. Of a deleted login's username only
a code that cannot be reversed is kept (see Importing backups). Deleting data also discards the
copy kept for **Undo last merge** (see Importing backups).
A backup file you saved stays where you saved it, with what it held at the time.

Report a privacy problem as described in [SECURITY.md](SECURITY.md).

## Importing backups

Import reads the file you choose, inside your browser. Nothing is sent anywhere. To merge
correctly, the encrypted vault keeps:

- when each item was last changed or deleted, with the site or field it belongs to, never a
  username, password or personal data value. Two accounts of one site are told apart by a
  **code** of the username, made with a key of your vault. The code cannot be turned back into
  the username. **After you delete a login, the code stays in the vault, encrypted, and goes into
  every backup file**, so that a later import knows which account was deleted. Whoever can open
  your vault or a backup can still check whether a username they guess is that one. A backup
  made before the deletion still holds the username;
- the code keys of the vaults you imported, so their deletions are recognised;
- the list of sites that were given generated values, so each keeps receiving the same ones. **It
  stays after you delete the records of one site. Deleting all records clears it**, and an older
  backup you import afterwards does not bring it back;
- until you resolve them, both values of anything that differed, passwords included.

- the state of the vault just before the last import or resolution, so **Undo last merge**
  can put it back. It is one encrypted copy of everything the vault holds, passwords included,
  and only the latest, with a short description of the action (it can name sites and
  usernames). A login that an import removed is in it until then. It is deleted when you undo, when you delete records, a login, a custom
  field, a personal data field or the alias service connection, when you disable an alias, and when
  you remove the extension.
  Backup files do not carry it.

A backup file carries all of the rest, and your alias service's API key, encrypted.

## Importing passwords from a browser

**Import passwords from a browser** reads the password file you export from Chrome, Edge, Brave
or Firefox, on your device, inside the extension. Nothing in it is sent anywhere. The file's text
is held in the memory of the extension's Dashboard page only from the moment you choose it until
the import succeeds, you press Cancel or Close, or the vault locks. If the import fails, the text
stays there so you can try again. Choosing another file or closing the page also discards it. It is
not stored by the extension, and no password from it goes into the Privacy Ledger, the dev log or a label. What you import is saved in the encrypted
vault like any saved login, and the copy kept for **Undo last merge** then holds the vault as it
was before (see Importing backups).

The file you exported is not in the extension's hands: it holds every password in plain text and
stays on your disk, and in the recycle bin, until you delete it. The extension cannot do that for
you.
