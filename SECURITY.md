# Security policy

## Reporting a vulnerability

Report privately through GitHub: [Report a vulnerability](https://github.com/icaromol/identity-firewall/security/advisories/new) on `icaromol/identity-firewall`. Do not open a public issue, pull request or discussion for it.

Include what you found, the steps or a proof of concept, and what an attacker gains.

This is a single-maintainer personal project. Targets, counted from the day you report:

| Step | Target |
| --- | --- |
| Acknowledge your report | 7 days |
| Confirm and triage (severity, whether it is in scope) | 14 days |
| Fix a high-severity issue | 30 days |
| Fix a medium or low-severity issue | 90 days |

The maintainer ([@icaromol](https://github.com/icaromol)) will keep you updated in the advisory, publish it once a fix is merged, and credit you if you want to be named. There is no bug bounty.

## Supported versions

Only the `main` branch. The extension is in early development and has no published release or tag yet (`package.json` is at `0.0.0`), so there are no older versions to patch.

## In scope

- **Vulnerabilities in this repository's code** and in the production dependencies it ships.
- **The vault and its keys:** a way to read vault data without the passphrase or passkey, to recover key material from storage, or to bypass the lock. The design is in [`docs/security-model.md`](docs/security-model.md).
- **Disclosure without consent:** a web page, or another extension surface, that makes the extension hand over real, synthetic or alias values the user did not approve, or that reads what the extension stored. The attacker models are in [`docs/threat-model.md`](docs/threat-model.md).
- **Supply chain:** a compromised or malicious dependency, workflow or build step that reaches what the project ships.
- **Violations of a privacy or security promise** made in the [README](README.md) or the docs.

## Out of scope

- **What the project does not claim.** It protects identity, not network privacy. It does not hide your IP address, fingerprint, DNS queries, cookies or traffic, so reports that a site can still see those are not vulnerabilities.
- **Features that are not built yet**, such as biometric authorization, email aliases and automatic detection of government and financial sites. The README lists them under "Not built yet".
- **The known detection limits** listed in the README (single-page-app signup forms, multi-step forms, third-party login widgets).
- **Automated scanner output without a working exploit**, and outdated browsers.
- Social engineering, physical attacks, and anything that requires a compromised device or a browser the attacker already controls.

## Safe harbor

Good-faith research that follows this policy is welcome. Test against your own browser profile and your own data, do not access or change other people's data, and give a reasonable time to fix before you disclose. The maintainer will not take legal action over research done this way.
