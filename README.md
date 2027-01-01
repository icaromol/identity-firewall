<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/icaromol/formmask/main/brand/horizontal-1line/formmask-horizontal-1line-white.svg">
    <img alt="FormMask" src="https://raw.githubusercontent.com/icaromol/formmask/main/brand/horizontal-1line/formmask-horizontal-1line-blue.svg" width="360">
  </picture>
</h1>

A browser extension that decides what each website gets to know about you. Instead of
handing every site your real name, e-mail, phone and the same password, you answer per
field: send the real value, send a generated one that is stable for that site, send the made-up
data of an identity you created, or send nothing.

It is local-first and open source. Everything lives in an encrypted vault inside your
browser. There is no server, no account with the project and nothing to sign up for. This
is a personal project, not a company.

> Your identity is yours. Every disclosure is an explicit authorization.

## What it does

- **Keeps an encrypted vault in your browser**, unlocked with a passphrase of at least 12
  characters or, once you turn it on, with Windows Hello or another passkey, and locks it again after inactivity (30 seconds by default).
- **Detects forms and classifies the fields of a full profile**: first and last name,
  birth date, national ID, gender, e-mail, phone, website, address (street, number,
  complement, city, state, postal code, country) and work (company, job title), plus custom
  fields you name yourself, which are always sensitive and never filled automatically. It also
  guesses which fields the site seems to
  require. Optional fields are denied unless you have a rule saying otherwise.
- **Asks what to send, per field.** The answers are Real, Alias (e-mail only), ID (the
  values of an identity), Generated (a made-up value that is the same every time for the same
  site) or Nothing. Your real data is only sent after you click, unless you turn on an opt-in
  setting.
- **Keeps identities**: sets of made-up data for Germany, the United States, the United
  Kingdom, France or Brazil, with fixed values. You can create up to 100 (merging backups can bring in more). One can be the default, or
  you can choose "Always ask". Phone numbers come from ranges reserved for fiction, except
  Brazil's, which may belong to someone. They are made-up data, not real data, and live in the
  encrypted vault like the rest ([ADR-035](docs/adr/ADR-035-identities.md)).
- **Applies your rules.** A default answer per field type can be set in the Dashboard.
  When every field on a form has a rule, the form is filled without asking.
- **Switches to Safe Mode on government and financial sites**, where it ignores your
  saved rules and asks about every field. You can also turn Safe Mode on by hand for any
  site.
- **Remembers logins per site**: after you submit one, a notice on the page saves it unless
  you discard it. It generates random passwords, also inside the page, and fills a saved login
  on request.
- **Keeps a local record of what each site received** (the Privacy Ledger) and of which
  form fields you submitted to a site, by field name only, never by value.
- **Fills an e-mail alias** from your own [addy.io](https://addy.io) or
  [SimpleLogin](https://simplelogin.io) account (one at a time), one per site, created only
  when you click. This is optional and the only time the extension uses the network. See
  [Privacy](PRIVACY.md).
- **Exports an encrypted backup**, restores it into an empty vault, and merges it into an existing one after a preview.
- **Imports passwords** from the file that Chrome, Edge, Brave or Firefox exports, after a preview; the vault's own password is never replaced, and the file is read on your device.

## What it does not do

- It does **not make you anonymous**. It does not hide your IP address, fingerprint, DNS,
  cookies or network traffic, and it is not a VPN or Tor. It controls what identity data
  a form receives, nothing more.
- It does not stop a site from keeping data you chose to send, or from collecting what you
  type yourself.
- It does not create site passkeys yet. Planned.
- It does not authorize anything with biometrics yet. Planned.
- It does not sync between devices. Moving to another device is done with a backup file.
- Forms that appear after the page has loaded are not in the popup and are not filled
  automatically; only the buttons beside their fields and above the form work there. Not every step of a
  multi-step form is covered either. See [Limitations](docs/limitations.md).

## Install from source

There is no store release yet. You need Node.js (CI uses 24) and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm build            # Chrome / Chromium -> .output/chrome-mv3
pnpm build:firefox    # Firefox -> .output/firefox-mv2
```

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, choose
  "Load unpacked" and select `.output/chrome-mv3`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary
  Add-on" and select `manifest.json` inside `.output/firefox-mv2`. The add-on is removed
  when Firefox closes. Passkeys do not work in the Firefox build; it is passphrase-only.

Then open the extension's toolbar icon to create your vault. The next step is the
[user guide](docs/user-guide.md).

## Documentation

For users:

- [User guide](docs/user-guide.md): create the vault, answer per field, rules, Safe Mode,
  logins, auto-lock, history.
- [Backup and recovery](docs/backup-and-recovery.md): what you lose without a backup and
  how to restore.
- [Privacy](PRIVACY.md): what is stored, where, and what leaves your device.
- [Limitations](docs/limitations.md): what it cannot do and the risks that remain.
- [Permissions](docs/permissions.md): every browser permission and why it is needed.

For the design: [`docs/product-vision.md`](docs/product-vision.md),
[`docs/threat-model.md`](docs/threat-model.md) and the phased
[`docs/roadmap.md`](docs/roadmap.md), which is the source of truth for status. If you work
on this with Claude Code, [`CLAUDE.md`](CLAUDE.md) has standing instructions and an index
of the docs.

## Status

Early development, not released. Phases 1 to 6 of the roadmap are done, and Phase 7 is
partly done (auto-lock and the Settings tab; biometric authorization is not
started).

## Development

The extension is a [WXT](https://wxt.dev) + Vue 3 + TypeScript project.

```bash
pnpm dev            # Chrome, with hot reload
pnpm dev:firefox    # Firefox, with hot reload
pnpm compile        # type-check only
pnpm check          # lint + type-check + unit tests, run by the pre-commit hook
```

Unit tests (Vitest) run as part of `pnpm check`. End-to-end tests (Playwright, in a real
Chromium) are separate:

```bash
pnpm exec playwright install chromium   # one-time setup
pnpm test:e2e                           # builds the extension, then runs tests/e2e/
```

`pnpm test:firefox` builds the Firefox extension and drives it in a real, headless Firefox:
the toolbar popup, the buttons in the page, aliases, identities, the Dashboard, saving a login, backup
export and import, and auto-lock (Selenium downloads Firefox and geckodriver if needed; `openssl`
makes the certificate of the fake addy.io and SimpleLogin, so nothing reaches the real ones). The auto-lock
test waits for the browser to be idle, so the run takes about a minute. CI runs it too.

To click through the extension by hand against test pages, see
[`tests/manual/README.md`](tests/manual/README.md). Per-phase execution plans are under
[`docs/plans/`](docs/plans/).

The website is a separate [Astro](https://astro.build) package in `site/`, with its own
lockfile: `cd site && pnpm install && pnpm test` builds and checks it. Its privacy page is
built from `PRIVACY.md`; the Portuguese translation has to be updated by hand.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request, and the
[Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately, as described in
[SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md), and
third-party material in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[AGPL-3.0](LICENSE).
