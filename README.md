# Identity Firewall

A local-first, open-source, privacy-first browser extension that lets you use a distinct
identity, credential, and/or alias per website instead of reusing one identity
(Google/Apple/Microsoft login, or one email/password) everywhere — and puts you in
explicit control of exactly what data each site receives.

This is a personal project, not a company or startup. No cloud backend, no account with
"us" required, no funding sought.

> Your identity is yours. Every disclosure is an explicit authorization.

## Status

Early development, not released. Phases 1–6 of the [roadmap](docs/roadmap.md) are
complete and Phase 7 is partly done: auto-lock and the Configuration tab are built, and
biometric authorization is not started. The roadmap is the source of truth for status.

### What works today

- A local encrypted vault, unlocked with a WebAuthn passkey (PRF) or a passphrase, with
  auto-lock after a configurable period of inactivity. Nothing leaves the browser.
- A per-site identity derived from a root secret, with a unique generated password saved
  per site (capture on submit, save, and fill from the popup).
- Detection of signup and login forms, classification of six personal-data fields (name,
  email, phone, national ID, address, birth date), and apparently-required vs. optional
  detection. Optional fields are denied by default.
- An approval flow in the popup with four responses per field: real, synthetic (derived
  per site), nonsense, and deny.
- A Policy Engine with global per-field default rules, editable in the Dashboard, and a
  per-site safe mode toggle that forces every field to be asked about.
- A local Privacy Ledger and a Dashboard (Options page) with a "Who knows what about me"
  view across all sites, Personal Data, Backup & Recovery, and Configuration tabs.

### Not built yet

- Email aliases (needs an alias provider integration) and passkeys for sites.
- Biometric authorization of sensitive fields. The ledger's authorization method is
  always empty today.
- Automatic detection of government and financial sites; safe mode is marked by hand.
- In-page autofill UI, and detection of dynamically rendered or multi-step forms.
  Known limits: single-page-app signup forms are not detected, a multi-step form can fill
  a hidden step, and a login form from a third-party widget may not be fillable.
- Revoking an identity, a privacy score, and a disclosure-reduction metric. These are
  unscheduled.

The full architecture, threat model, data model, and phased roadmap live under
[`docs/`](docs/). Start with [`docs/product-vision.md`](docs/product-vision.md) for the
*why*, and [`docs/roadmap.md`](docs/roadmap.md) for the *what's next*.

If you're working on this with Claude Code, [`CLAUDE.md`](CLAUDE.md) has standing
instructions and a full index of the docs.

## Development

The extension is a [WXT](https://wxt.dev) + Vue 3 + TypeScript project, pinned to `wxt@0.21.4`. The per-phase execution plans are under [`docs/plans/`](docs/plans/).

```bash
pnpm install
pnpm dev            # Chrome, with hot reload
pnpm dev:firefox    # Firefox, with hot reload
pnpm build          # production build -> .output/
pnpm compile        # type-check only (vue-tsc)
pnpm check          # lint + compile + unit tests -- what Husky's pre-commit hook runs
```

Load the built extension unpacked: `chrome://extensions` → enable Developer mode → "Load unpacked" → select `.output/chrome-mv3` (or `.output/chrome-mv3-dev` when running via `pnpm dev`). For Firefox: `about:debugging#/runtime/this-firefox` → "Load Temporary Add-on" → select `manifest.json` inside `.output/firefox-mv2`.

### Testing

Unit tests (Vitest, mocking the browser API via `fakeBrowser`) run as part of `pnpm check`.
End-to-end tests (Playwright, driving the real built extension in an actual Chromium
instance) are separate — they're slower and need a browser binary not guaranteed present
on every machine, so they're not part of the pre-commit hook:

```bash
pnpm exec playwright install chromium   # one-time setup
pnpm test:e2e                           # builds the extension, then runs tests/e2e/
```

For clicking through the extension by hand against real-shaped forms (signup, login,
required/optional field mixes, Safe Mode, and the two documented dynamic-rendering
limitations), see [`tests/manual/README.md`](tests/manual/README.md).

Recommended IDE setup: [VS Code](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar).

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request, and the
[Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately, as described in
[SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md), and
third-party material in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[AGPL-3.0](LICENSE) — chosen so that any hosted fork or derivative of this privacy tool
stays open, in the same spirit as other privacy-focused projects (e.g. Bitwarden).
