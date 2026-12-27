# Changelog

All notable changes to this project are recorded here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The extension has no tagged release yet (`package.json` is at `0.0.0`), so everything so far is under Unreleased. The maintainer edits this file by hand.

For the phase-by-phase story of how the code got here, see [`docs/roadmap.md`](docs/roadmap.md) and the recaps in [`docs/changelog/`](docs/changelog/).

## [Unreleased]

### Added

- Optional e-mail aliases through your own addy.io account: one per site, created only when you click, listed and disabled in the Dashboard ([ADR-023](docs/adr/ADR-023-addy-email-aliases.md)). The extension makes network requests only to app.addy.io, and only after you connect.
- The Dashboard shows which sites have which of your data: an overview (real, fake, denied), a view by site and one by data type, with filters and search. "Record which fields are sent" now keeps the kind of data (never the value) on every site, including what you type by hand.
- Community files: security policy, contributing guide, code of conduct, third-party notices, issue forms and a pull request template.
- A CI workflow that installs with the frozen lockfile and runs `pnpm check`, the Chrome and Firefox builds, the Playwright end-to-end tests and `pnpm audit --prod`.
- Dependabot updates for npm and GitHub Actions, with a 7-day cooldown.
- A documentation checker (`scripts/check-docs.mjs`) for links, stale statements and required files.
- Local encrypted vault unlocked with a passphrase and, optionally, a WebAuthn passkey such as Windows Hello (PRF), with auto-lock after inactivity.
- Add and remove passkeys in Dashboard → Configuration, confirmed with the passphrase.
- Per-site identities derived from a root secret, with a unique generated password per site.
- Signup and login form detection, personal-data field classification, and an approval flow with real, synthetic, nonsense and deny responses.
- Policy Engine with global per-field rules, a per-site safe mode, and a local Privacy Ledger.
- Dashboard (Options page) with a view of what each site knows, Personal Data, Backup & Recovery, and Configuration tabs.
- A standalone password generator in the popup and a local, vault-gated dev log.

### Changed

- **Breaking:** the vault now has a random data key wrapped by each unlock method ([ADR-022](docs/adr/ADR-022-wrapped-data-key.md)). Vaults created earlier do not open and are not migrated: export a backup first, reinstall, restore. Backup files stay compatible.
- The vault passphrase is mandatory at setup and restore.
- New vault passphrases must have at least 12 characters.
- Autofill skips hidden fields and requires a click before filling real data.

### Fixed

- Production dependencies updated to clear high-severity advisories.
- Firefox: confirming "Import" of a backup failed with "Proxy object could not be cloned".
