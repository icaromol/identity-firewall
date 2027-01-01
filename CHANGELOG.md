# Changelog

All notable changes to this project are recorded here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The extension has no tagged release yet (`package.json` is at `0.1.0`), so the `0.1.0` section has no date. The maintainer edits this file by hand.

For the phase-by-phase story of how the code got here, see [`docs/roadmap.md`](docs/roadmap.md) and the recaps in [`docs/changelog/`](docs/changelog/).

## [Unreleased]

### Added

- A notice in the top right corner of the page after you send a login: Save or Update, and Discard. A new login saves by itself after a few seconds; a saved password changes only when you press Update. Discard also removes that submit from the record of submitted fields and disables the alias made for that sign-up ([ADR-037](docs/adr/ADR-037-save-notice-generator-passphrase-hint.md)).
- "Generate password" beside password fields, which also fills the confirmation.
- Choosing the passphrase: typed twice, a strength meter (zxcvbn-ts) and an optional hint, stored unencrypted.
- The store listing (name and summary) in English and Brazilian Portuguese, through `_locales`. The interface stays in English.
- Listing texts, requirements and images for both stores in [`docs/store/`](docs/store/). The package icons now have the artwork at three quarters of the canvas.
- SimpleLogin as a second e-mail alias service, next to addy.io. You pick one in the connect box and only one is connected at a time. It has its own optional permission for `app.simplelogin.io`, asked for when you press Authorise, and the extension calls only the service you connected ([ADR-033](docs/adr/ADR-033-alias-provider-interface.md), [ADR-034](docs/adr/ADR-034-alias-provider-permissions-and-disclosure.md)).
- The privacy policy, the store drafts, the website and the limitations page now name both services. Aliasfill's MIT notice is in the third-party notices.
- Identities: sets of made-up data for a country (Germany, the United States, the United Kingdom, France or Brazil), with fixed values. You can create up to 100 (merging backups can bring in more). Create, rename, generate again and delete them in the Dashboard's Identities tab, and mark one as the default or choose "Always ask". "ID" is a new answer next to Real, Alias, Generated and Nothing, in the popup, in rules, as the default behaviour and in the buttons on the page. Phone numbers come from ranges reserved for fiction, except Brazil's, which may belong to someone and says so. Identities live in the encrypted vault and are part of backups, imports and "Delete all records", and the page never sees their names ([ADR-035](docs/adr/ADR-035-identities.md)). The country data is adapted from Aliasfill (MIT).
- Import of passwords from the file exported by Chrome, Edge, Brave or Firefox, in the Dashboard's Backup tab. A preview comes first; the vault's password is kept and the file's other one waits under Resolve differences; the import is one write that **Undo last merge** reverts; app (`android://`) rows and other rows that are not websites are skipped. The file is read on your device and nothing is sent anywhere ([ADR-038](docs/adr/ADR-038-browser-password-import.md)).
- A test in real Firefox that creates a German identity, sets it as the default and fills a form from it, then does the same with "Always ask".

### Changed

- A sign-up with only a password and its confirmation, both with the same value, and no `autocomplete`, now counts as a new password, so a login sent while the vault is locked no longer replaces it.
- A login is no longer saved on submit, and the "Auto-save without asking" setting is gone.
- The button beside a field is larger and has no border, menu descriptions use a lighter type, and "Fill with ID Firewall" is white.
- "Who knows what" shows only the latest answer for the e-mail, and the Brazilian phone warning is a "?" tooltip.
- The answer once called "Fake" is now called "Generated" everywhere you see it: the popup, the Dashboard, the menus in the page, the documents, the store listings, the website and the screenshots. Nothing stored changes.

- The popup shows one row per field with an icon and a button that says how many fields it fills. Safe mode, "Deny optional fields", the password generator and the session's list of sites are under "More options".
- The "Deny" answer is now called "Nothing".
- Dashboard: tabs are "Who knows what", "Personal data", "Backup" and "Settings"; "Resolve differences" appears only while something differs; the header has a Lock button.
- National ID can be answered with Generated (test CPF with valid check digits, which may coincide with a real person's number: for testing your own apps), in the popup, in rules and in the buttons on the page, and the "Highly sensitive" label is gone. Its real value is still never filled automatically ([ADR-032](docs/adr/ADR-032-fake-national-id.md)).
- Personal data labels every field, with an icon, in two columns, with the default answer at the top.
- "Who knows what" shows one card per site; dated history, saved logins, the alias and delete buttons are under "Details".

## [0.1.0]

### Added

- Optional e-mail aliases through your own addy.io account: one per site, created only when you click, listed and disabled in the Dashboard ([ADR-023](docs/adr/ADR-023-addy-email-aliases.md)). The extension makes network requests only to app.addy.io, and only after you connect.
- The Dashboard shows which sites have which of your data: an overview (real, generated, denied), a view by site and one by data type, with filters and search. "Record which fields are sent" now keeps the kind of data (never the value) on every site, including what you type by hand.
- Community files: security policy, contributing guide, code of conduct, third-party notices, issue forms and a pull request template.
- A CI workflow that installs with the frozen lockfile and runs `pnpm check`, the Chrome and Firefox builds, the Playwright end-to-end tests and `pnpm audit --prod`.
- Dependabot updates for npm and GitHub Actions, with a 7-day cooldown.
- A documentation checker (`scripts/check-docs.mjs`) for links, stale statements and required files.
- Local encrypted vault unlocked with a passphrase and, optionally, a WebAuthn passkey such as Windows Hello (PRF), with auto-lock after inactivity.
- Add and remove passkeys in Dashboard → Configuration, confirmed with the passphrase.
- Per-site identities derived from a root secret, with a unique generated password per site.
- Signup and login form detection, personal-data field classification, and an approval flow with real, alias, synthetic (generated) and deny responses.
- Policy Engine with global per-field rules, a per-site safe mode, and a local Privacy Ledger.
- Dashboard (Options page) with a view of what each site knows, Personal Data, Backup & Recovery, and Configuration tabs.
- A standalone password generator in the popup and a local, vault-gated dev log.
- A full profile of 17 fields in place of the first six, with joined full-name and address fields and dropdown filling, plus your own custom fields, which are always treated as sensitive.
- Radio and checkbox answers, fields recognised by their visible label in English and Portuguese, and a "Fill by hand" list of required fields the popup cannot fill.
- A default behaviour setting that only preselects an answer in the popup for fields no rule answers.
- Buttons in the page: one beside each recognised field and a "Fill with ID Firewall" button above the form. The form button never writes a real value ([ADR-029](docs/adr/ADR-029-in-page-buttons.md)).
- A preview of the fields before and after filling, and a record of the labels of submitted fields.
- Several password accounts per site.
- Deletion of site records and saved logins in the Dashboard.
- Import and merge of a backup into an existing vault, with undo of the last merge.
- Safe Mode turns on by itself for addresses that look like government or financial sites.
- A privacy statement you must accept before a vault is created or restored, and the Chrome Web Store Limited Use statement in [`PRIVACY.md`](PRIVACY.md).
- On Firefox, a fixed add-on ID, a minimum version of 140 and data collection declarations. Both data permissions are optional and requested only when you authorise addy.io.
- The Identity Firewall brand: icons, logo and the mark in the interface.
- A landing page and a privacy page in English and Portuguese, under `site/`.
- User guide, privacy, limitations and permissions documentation, store listing drafts and store screenshots.
- Browser tests in a real Firefox, run by CI.

### Changed

- The extension is now called FormMask.
- **Breaking:** the key derivation labels changed with the rename. Vaults and backup files made before it do not open and are not migrated: the vault is reported as outdated and left untouched, and the backup is refused as incompatible. Their data opens only in the earlier version and has to be copied by hand.
- **Breaking:** the vault now has a random data key wrapped by each unlock method ([ADR-022](docs/adr/ADR-022-wrapped-data-key.md)). Vaults created earlier do not open and are not migrated: export a backup first, reinstall, restore.
- The vault passphrase is mandatory at setup and restore.
- New vault passphrases must have at least 12 characters.
- Autofill skips hidden fields and requires a click before filling real data.
- **Breaking:** the nonsense response type was removed. Existing nonsense rules are not migrated.
- A required field no longer starts on Deny in the popup, except national ID fields and Safe Mode sites, which start blank.
- The local dev log is off by default.
- Connecting addy.io takes two steps: authorise access to app.addy.io, then paste the API key.
- The popup, the Dashboard and the buttons in the page show plain words instead of internal names, on white surfaces.

### Fixed

- Production dependencies updated to clear high-severity advisories.
- Forms are filled on Firefox, and a country field is no longer read as your name.
- A submit is rejected if the vault locks while an alias request is failing, instead of still filling the page.
- Firefox: confirming "Import" of a backup failed with "Proxy object could not be cloned".
