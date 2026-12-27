# Contributing

Thanks for helping. This project has one maintainer, so a small, focused pull request that fits the scope below gets reviewed fastest. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Scope

Identity Firewall: a local-first, open-source, privacy-first browser extension that keeps a distinct identity, credential and/or alias per website, and puts the user in explicit control of what each site receives.

A change belongs here if it serves that purpose and keeps the seven principles in [`docs/product-vision.md`](docs/product-vision.md) §5: local-first, user-owned, minimization, explicit consent, isolation, transparency, and no promise of anonymity.

Non-goals, so you can see them before you spend time:

- No cloud backend, account system or server the project has to run.
- No blockchain, token, VPN, Tor, private DNS, custom browser, DID/VC infrastructure or mandatory SDK in the MVP.
- No custom cryptography. The vault uses the Web Crypto API and audited libraries.
- No claim of hiding IP address, fingerprint, DNS, cookies or network traffic.

The phase-by-phase plan is in [`docs/roadmap.md`](docs/roadmap.md). Work that belongs to a later phase is not accepted early.

## When to open an issue first

| Your change | Open an issue first? |
| --- | --- |
| Typo, broken link, small docs fix | No, send the PR |
| Bug fix | No if the fix is obvious and small. Otherwise yes, with the steps to reproduce |
| New feature, new option, new input or output format | Yes, and wait for the maintainer to accept it |
| Change to a default setting or a public behavior | Yes |
| Anything touching security or privacy behavior | Yes. For a vulnerability, use the [private report](SECURITY.md) instead |
| New dependency, or a change to the architecture | Yes. Architecture decisions are discussed in the issue and recorded as an ADR in [`docs/adr/`](docs/adr/) |

A feature pull request with no accepted issue will probably be closed, and the time you spent is the real cost of that. Ask first.

## Setup

You need Node.js (CI runs 24) and [pnpm](https://pnpm.io) (CI runs 12.18.0).

```bash
pnpm install --frozen-lockfile
pnpm dev            # Chrome, with hot reload
pnpm dev:firefox    # Firefox, with hot reload
```

Load the built extension unpacked as described in the [README](README.md#development).

| Command | What it does |
| --- | --- |
| `pnpm check` | Lint (Biome), type-check (`vue-tsc`) and unit tests (Vitest). The Husky pre-commit hook runs it |
| `pnpm lint:fix` | Apply Biome's fixes and formatting |
| `pnpm build` | Production build for Chrome into `.output/` |
| `pnpm build:firefox` | Production build for Firefox |
| `pnpm test:e2e` | Build, then run the Playwright end-to-end tests in Chromium. Run `pnpm exec playwright install chromium` once first |
| `pnpm test:firefox` | Build for Firefox, then test the popup, the buttons in the page, aliases, the Dashboard, saving a login, backup and auto-lock in a real headless Firefox. CI does not run it |
| `pnpm audit --prod` | Check production dependencies for known advisories |

Run `pnpm check` before you push. The [CI workflow](.github/workflows/ci.yml) runs all of the commands above except `lint:fix` and `test:firefox`.

## Branches

Branch from `main`, one branch per change, named after the Conventional Commits type: `feat/short-name`, `fix/short-name`, `docs/short-name`. From a fork, the same names apply.

## Commits and pull requests

Titles follow [Conventional Commits](https://www.conventionalcommits.org/): `type: short description` in the imperative, lowercase, no period. Types in use: `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`. Use `fix(deps)` for dependency bumps that close a vulnerability.

There is no automated release tooling, so the maintainer writes [`CHANGELOG.md`](CHANGELOG.md) by hand; you do not need to edit it or the version.

The project has no stable public surface yet (the version is `0.0.0`), so nothing is versioned as a breaking change for now.

In the PR description say what changed and why, link the issue, and tick the template's checklist. Keep one change per PR, even when two fixes touch the same file.

## Reporting bugs

Use the bug form. The most useful report has the steps, the commit you built, and your browser and operating system. **Do not attach files with private data**, and do not paste private URLs, vault contents, passwords or passphrases: reproduce with public or synthetic data, or describe the file. Anything attached to a public issue is public.

Security problems go to the [private report](SECURITY.md), never to a public issue.

## Licensing

The project is [AGPL-3.0](LICENSE). By submitting a contribution you agree that it is licensed under the same terms (inbound equals outbound). There is no CLA and no sign-off line to add. Third-party material and its licenses are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## How decisions are made

The maintainer decides, in public, in the issue or PR. The criteria, in order:

1. Does it keep the seven principles, especially explicit consent and no promise of anonymity?
2. Does it fit the current phase of the [roadmap](docs/roadmap.md) and the scope above?
3. What does it cost to maintain, and is there a mature library that already does it?
4. How common is the need?

Architecture decisions start as an issue, and the result is written down as an ADR in `docs/adr/`. Saying no is part of keeping a one-person project alive; a closed issue is not a judgment of your idea.

## You answer for your contribution

Use whatever tools you like. You answer for every line you submit: you have read it, you can explain it, you ran it, and you have the right to license it. A pull request that cannot be explained by its author will be closed.
