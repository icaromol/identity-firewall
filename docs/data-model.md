# Data Model

This document defines what data the vault holds, how each field is classified by sensitivity, and what a site can actually get back when it asks for a field. For how identities are derived and isolated, see [identity-model.md](identity-model.md); for the overall system this sits inside, see [architecture.md](architecture.md).

## The vault's data tree

Conceptually, everything the system stores is this one logical tree:

```text
Vault
├── RootIdentity
├── PersonalData (the 17-field profile: Personal, Contact, Address, Work)
├── ServiceIdentities (one entry per origin, e.g. github.com, reddit.com, discord.com)
├── Credentials
├── Aliases
├── AliasProviderConfig (optional — see below)
├── Policies
└── PrivacyLedger
```

- **RootIdentity** — the single root key and derivation material described in [identity-model.md](identity-model.md). Never leaves the vault.
- **PersonalData** — the user's actual attributes (first and last name, birth date, CPF/national ID, gender, email, phone, website, street, number, complement, city, state, postal code, country, company, job title). This is the pool that gets selectively, explicitly disclosed — never handed over wholesale.
- **ServiceIdentities** — one entry per origin: an identifier, which credential *kinds* exist and how many aliases, and history, for that specific site, as defined in [identity-model.md](identity-model.md). The actual credential/alias *values* are not part of this entry — see "Storage tiers" below.
- **Credentials** — passwords and passkeys, scoped per service identity.
- **Aliases** — generated substitute values (email aliases, usernames, etc.) used in place of real personal data where appropriate. An email alias entry round-trips the fields a real alias provider actually needs: `provider` (e.g. `simplelogin`, `addy`, or `none`), `providerAliasId` (the provider's own ID, needed to later toggle/delete it), `value` (the alias address itself), and `note`/`hostname` (the site it was minted for — SimpleLogin has a native `hostname` field for exactly this; addy.io does not, so we own that tagging convention ourselves via its `description` field). See `docs/research/email-alias-integration.md` for the full provider comparison.
- **AliasProviderConfig** — optional, the user's own connection to one alias provider ([ADR-033](adr/ADR-033-alias-provider-interface.md)): `provider` (`none` by default, `addy` or `simplelogin` once one is connected), the user's API key, the account's plan and, for addy.io only, the username subdomain new aliases are created on. This key is never sent anywhere except directly from the user's browser to the connected service (addy.io or SimpleLogin) — see the "our server vs. the user's own chosen third party" distinction in [ADR-007](adr/ADR-007-no-server-dependency.md).
- **Policies** — the rules that decide, per field and per sensitivity level, whether to auto-allow, alias, ask, or deny. The engine that applies these lives in `docs/privacy-model.md` (sibling doc); this document only defines the data those policies act on.
- **PrivacyLedger** — a local (never blockchain) log of what each site requested, what was disclosed, what was denied, and how the disclosure was authorized. Its behavior is detailed in `docs/privacy-model.md` (sibling doc).

### Storage tiers (not one blob)

This logical tree is **not** stored as a single encrypted blob. Per [ADR-015](adr/ADR-015-three-tier-vault-storage.md), it's split across three independently-encrypted tiers, so that checking one site's credentials never requires decrypting every other site's secrets, PersonalData, or anything else:

| Tier | Holds | Decrypted when |
|---|---|---|
| **Index** | RootIdentity + per-origin metadata only (identifier, credential *kinds* present, alias count, history) — no credential/alias values | Every unlock |
| **Personal data** | PersonalData, unchanged shape, its own independent ciphertext | Whenever PersonalData is read/written |
| **Site payload** (one per origin) | That origin's real Credentials/Aliases values | Only when that specific origin is actually accessed |

How each tier is actually encrypted, and how its key is derived, is covered in `docs/security-model.md` (sibling doc) — this document is about the shape of the data, not its protection mechanism.

## Field sensitivity classification

Every attribute the vault might hold is assigned a sensitivity level, and each level has a default behavior when a site requests it:

| Level | Examples | Default behavior |
|---|---|---|
| **Public** | country, state (language and timezone are planned, not stored fields) | Ask (the baseline is Ask for every field) |
| **Private** | email, website, city, company, job title (`username` is planned, not a stored field yet) | Email: alias once an alias service is connected (`AliasProviderConfig.provider` is `addy` or `simplelogin`), otherwise Ask. The others: Ask |
| **Sensitive** | first and last name, birth date, national ID/CPF, gender, phone, street, number, complement, postal code. Official documents and financial information are planned | Ask. The real value of a national ID is never filled automatically ([ADR-032](adr/ADR-032-fake-national-id.md)) |

The stored `PersonalData` fields today are exactly seventeen: `firstName`, `lastName`, `birthDate`, `nationalId`, `gender`, `email`, `phone`, `website`, `street`, `number`, `complement`, `city`, `state`, `postalCode`, `country`, `company` and `jobTitle`. There is no combined `name` or `address`: a form field that holds several of them (a full name, a single address line) is answered with the parts joined, and only when every part would be answered the same way. Beside them, `PersonalData.customFields` holds the user's own `{ id, label, value }` items ([ADR-026](adr/ADR-026-custom-fields.md)): always sensitive, with no default action, answered only with Real or Deny and never automatically. `PersonalData.personas` holds the user's identities ([ADR-035](adr/ADR-035-identities.md)): `{ id, name, country, values, createdAt }`, where `values` are made-up first and last name, birth date, e-mail on `example.com`, phone from a range reserved for fiction (except Brazil's, which has none, so the number may belong to someone), street, house number, town, region, postcode, country and company, plus a CPF and a neighbourhood for Brazil, fixed until the user regenerates them. `PersonalData.defaultPersonaId` names the one offered first; without it the user is asked only when no rule names an identity and the site was given none (a rule comes first, then the identity the site got, then the default). The vault index also holds one profile setting, `defaultBehaviour` (`aliasAndFake`, `persona`, `real`, `ask` or `deny`, [ADR-027](adr/ADR-027-default-behaviour.md)): what the popup preselects for a field no rule answers, never a fill by itself. The sensitivity levels and default actions above live in `shared/vault-schema.ts` (`PERSONAL_DATA_FIELD_SENSITIVITY`, `PERSONAL_DATA_FIELD_DEFAULT_ACTION`).

These defaults are exactly that — defaults. The Policy Engine (`docs/privacy-model.md`, sibling doc) can override them per field globally or per site (a rule per field type, optionally scoped to one origin), and a site the user has put in safe mode always resolves to Ask regardless of any stored rule — see `docs/privacy-model.md` for that behavior. Rules that bundle several fields (e.g. "name + address but never CPF" for a category of sites) are planned, not implemented.

## Response types per field

When a site requests a given field, the vault can respond in one of four ways:

| Response | Meaning | Example |
|---|---|---|
| **Real** | The actual, true value | Name → `Ícaro` |
| **Alias** | A substitute value that is valid where the site checks format/uniqueness, but not the user's real value | Email → `a8f92@alias...` |
| **Synthetic** | A plausible but fabricated value | Name → `João Silva` |
| **Deny** | Nothing is sent | Phone → *not sent* |

**Caveat that must hold everywhere this model is applied:** synthetic values must never be used where a real value is legally or functionally required. This specifically includes banking, government, healthcare, insurance, payments, contracts, and official-ID contexts. Feeding a fabricated CPF or name into a financial or government system is not a privacy feature — it's a way to break the user's own account or run afoul of a legal requirement. Testing your own application with made-up data is not such a case. For sites the user has marked as safe mode, the Identity Firewall asks for every field instead of resolving anything automatically. It does not detect such sites by itself; see `docs/privacy-model.md` for how safe mode works today.

## "Optional" is not ground truth

A site's HTML form will often mark a field as required or optional (e.g. via the `required` attribute, or visually with an asterisk). This model treats that signal as informative but **not authoritative**: a field's own backend does not always enforce what its form implies. A field marked optional in markup may still be silently required by server-side validation, and conversely.

The classifier counts a field as apparently required when it has the `required` attribute, `aria-required="true"` or an asterisk in its visible label. Consequently, the classifier's job is to report a field as **"apparently optional"** rather than definitively optional, and the UI should reflect that hedge rather than presenting the form's own claim as settled fact. Optional (or apparently-optional) fields are blocked by default regardless — the user only sees a prompt when a genuine decision is needed, not for every field a site happens to render.

## Generated passwords (Phase 5)

The local password generator (`shared/passwordGenerator.ts`) produces a 20-character string by default, drawn from a fixed 80-character set: uppercase and lowercase Latin letters, digits, and 18 symbols (``!@#$%^&*()-_=+[]{}``) chosen to be broadly accepted by real-world password policies — no space, no quote/backslash characters that occasionally trip up naive form validators. `crypto.getRandomValues` (Web Crypto) is the only randomness source, with rejection sampling to keep every charset character equally likely rather than a plain modulo, which would slightly favor the charset's first 16 entries (256 isn't evenly divisible by 80). 20 characters against an 80-character alphabet is roughly 126 bits of entropy (log2(80) ≈ 6.32 bits/char × 20) — comfortably beyond what any realistic offline attack budget threatens, and long enough that trimming the charset for readability was judged not worth the entropy cost.

## Where the rest of this lives

- [identity-model.md](identity-model.md) — how ServiceIdentities are derived and kept unlinkable from each other.
- `docs/privacy-model.md` (sibling doc) — the Policy Engine that decides what to do with each field by default, and the Privacy Ledger's full behavior and UI ("what does this site know about me?").
- `docs/security-model.md` (sibling doc) — how each of these fields is encrypted and protected at rest, and how the vault's keys are managed.
