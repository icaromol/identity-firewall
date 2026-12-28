# Privacy Model

This document describes what the Identity Firewall actually does with a site's data request: how it detects and classifies fields, what the user can choose to hand over, how that choice is remembered so the user isn't asked the same question twice, and — just as important — what this system does **not** do. It is the *what is disclosed, to whom, under what policy* companion to [security-model.md](security-model.md) (*how* it's technically secured) and [threat-model.md](threat-model.md) (*which attacker* each control answers).

Sections below mix what is built with what is designed but not built yet. Each one says which is which, and anything labelled **Planned** does not exist in the code today. For the current phase status see [roadmap.md](roadmap.md).

The philosophy behind everything below fits in one sentence:

> **The site does not decide which data you hand over. You do.**

## The Identity Firewall consent flow

When a site asks for data — via a registration form, a login form, or (later) a native API request — the flow is:

```text
SITE
 ↓
Requests data
 ↓
Extension detects (form/field scan)
 ↓
Classifies (field type + apparent requirement)
 ↓
Policy Engine (checks standing rules)
 ↓
Identity Firewall (surfaces anything outside policy)
 ↓
User
 ↓
Authorizes / denies
 ↓
Vault
 ↓
Site
```

The Firewall detects each field a site is asking for, classifies it by type (email, name, phone, national ID, etc.) and by **apparent** requirement — "apparently required" vs. "apparently optional." The word "apparent" matters: HTML form markup does not reliably reflect what a backend actually enforces, so a field marked `optional` in the DOM is presented to the user as *apparently* optional, never as a guaranteed fact. **Fields flagged as optional are blocked/denied by default** — the user has to deliberately opt back in, rather than opt out of a wall of pre-checked fields.

### Example approval UI (design mockups)

The two mockups below are design sketches, not screenshots. The built popup is simpler: under the site's address it shows one row per recognised field, with the page's label and a dropdown of the responses available for that field. Under the label, when they apply, are the kind of data, "Highly sensitive" and "optional". The Policy Engine pre-fills every field it can resolve, a field it leaves at Ask with no rule starts on the user's default behaviour (Alias and generated, ID, Real, Ask or Nothing; [ADR-027](adr/ADR-027-default-behaviour.md)), which only pre-selects and never fills by itself, and a "Deny optional fields" button under "More options" sets every optional field to Nothing in one click. Only the profile fields ([ADR-025](adr/ADR-025-full-profile.md)) and your custom fields ([ADR-026](adr/ADR-026-custom-fields.md)) are recognised; radios and checkboxes never are, and a required field that is not recognised is listed to be filled by hand.

A site requesting seven fields might surface like this:

```text
┌────────────────────────────────────┐
│ 🔐 example.com                     │
│                                    │
│ This site is requesting 7 fields   │
│                                    │
│ ✓ Email             private        │
│ ✓ Name              sensitive      │
│ ⚠ National ID (CPF) sensitive      │
│ ? Phone             optional       │
│ ? Birth date        optional       │
│ ? Gender            optional       │
│                                    │
│ Optional fields have been blocked. │
│                                    │
│ [Review]     [Authorize]           │
└────────────────────────────────────┘
```

A variant surfaced elsewhere in the design frames the same idea with explicit per-field actions:

```text
┌──────────────────────────────────┐
│       EXAMPLE.COM                │
│                                  │
│ Requests 7 fields                │
│                                  │
│ 🔴 National ID (CPF) required    │
│ 🟡 Name              required    │
│ 🟢 Email             required    │
│ ⚪ Phone              optional   │
│ ⚪ Birth date         optional   │
│ ⚪ Gender             optional   │
│ ⚪ Company            optional   │
│                                  │
│ [Deny optional fields]           │
│ [Review]                         │
└──────────────────────────────────┘
```

Both are expressions of the same rule: **required fields get reviewed and consciously authorized; optional fields are denied unless the user asks otherwise.** The design sketched three top-level actions: **Approve all**, **Approve selected**, **Deny**. Only the per-field choice and "Deny optional fields" were built; there is no "Approve all" button, because the Policy Engine already pre-fills what it can resolve.

## The four response types

For each field the user chooses to act on, the Firewall supports distinct response types — not just yes/no. Real, Synthetic (shown to the user as "Generated"), ID and Deny are implemented. **ID** writes the made-up values of one of the user's identities ([ADR-035](adr/ADR-035-identities.md)). **Alias** is offered for email only and uses the user's own addy.io or SimpleLogin account ([ADR-023](adr/ADR-023-addy-email-aliases.md), [ADR-033](adr/ADR-033-alias-provider-interface.md)). National ID is offered as Real, Synthetic, ID or Deny, never Alias ([ADR-032](adr/ADR-032-fake-national-id.md)).

### 🟢 Real

Delivers the actual value.

```text
Name → Ícaro
```

### 🟡 Alias / Random

Delivers an artificially generated value that remains **valid** wherever possible (passes the site's own format validation).

```text
Email → x82k91@alias...
```

This is particularly useful for later identifying which site leaked or sold a piece of data, since each site gets a distinct alias value.

### 🟣 Synthetic

Delivers a plausible-looking but fabricated value — something that looks like real data of the right shape, without being either the user's real value or an obviously fake one. The value is derived deterministically per site ([ADR-016](adr/ADR-016-deterministic-synthetic-values.md)), so the same site always receives the same fabricated value.

```text
Name → João Silva
```

### ⚫ Deny

Delivers nothing.

```text
Phone → NOT SENT
```

**Warning, stated explicitly in the design:** synthetic values must be used with care. Some fields are subject to a site's own validation, and — more importantly — supplying fabricated data to a site where real information is **legally or functionally required** can cause real problems for the user. This applies especially to:

- banks;
- government services;
- healthcare;
- insurance;
- payments;
- contracts;
- official identification.

The system does not prevent the user from choosing Synthetic on such a site. Safe mode, below, is the mechanism that keeps those sites from being filled automatically; the popup does not otherwise warn about fabricated values.

## The high-trust / government site exception

Certain sites are meant to be treated as **high trust / sensitive**. Examples: `gov.br`, banks, the tax authority (Receita Federal).

**Implemented:** safe mode is a per-site toggle in the popup. The user marks a site manually, and the origin is stored in the vault index (`highTrustOrigins`). For a site in safe mode, the Policy Engine returns Ask for every field, overriding any stored rule, so nothing is filled automatically and every field needs a conscious, reviewed decision. The popup shows:

> ⚠️ This site has been identified as a government/financial service. Automatic identity autofill has been disabled.

**Planned:** automatic detection of such sites via domain, TLS certificate, or community-maintained lists. None of that exists. The warning above appears only because the user turned safe mode on, and it does not claim any detection happened. Detection would need an external data source, which this project does not have and, per [ADR-001](adr/ADR-001-local-first.md) and [ADR-007](adr/ADR-007-no-server-dependency.md), should not depend on.

```text
⚠️ Sensitive service

Requesting:
National ID (CPF)
Name
Birth date

[Review and authorize]
```

The rule this encodes: the more consequential the site, the less the system should try to be clever or invisible on the user's behalf. Safe mode trades convenience for certainty exactly where a wrong or fabricated value would carry real-world legal or functional consequences.

## The Privacy Ledger

Every data-sharing event — approved, denied, or fabricated — is written to a local, append-only log: the **Privacy Ledger**. It is local, not a blockchain; there is no distributed or shared ledger involved, just a durable local record. It is stored in the vault index, and both the manual path (the user submits decisions) and the automatic path (the Policy Engine resolved every field) record an entry.

Each entry records (`PrivacyLedgerEntry` in `shared/vault-schema.ts`):

- `at` (timestamp)
- `origin` (the requesting site)
- `requestedFields`
- `disclosedFields` (each disclosed field with the **value type** given: real / alias / synthetic)
- `deniedFields`
- `authorizationMethod`, which is always `null` today. The field exists so a future biometric or PIN gate has somewhere to record itself, but no such gate exists yet.

An entry does not record which Service Identity was used.

### Example entry (design mockup)

The authorization line in this mockup is **planned**; today an entry has no authorization method.

```text
08/27/2026 — 14:31

example.com

Requested:
7 fields

Disclosed:
Email → alias
Name → real

Denied:
National ID (CPF)
Phone
Birth date

Authorization:
Fingerprint
```

The Dashboard view also joins it with the record of submitted fields ([ADR-021](adr/ADR-021-submission-history-labels-only.md)), by site and by data type. Two views aggregate this history into a standing answer to **"What does this site know about me?"**: a per-site section in the popup, and a "Who knows what" tab in the Dashboard (Options page) that lists every origin with a recorded disclosure or denial. The sketch below is a mockup; it shows an identity name and a username field that the built views do not have.

```text
GITHUB

Identity:
github-7F82

Disclosed:
✓ Email
✓ Username

Denied:
✕ Name
✕ Phone
✕ Birth date

Last access:
08/27/2026
```

This turns the product from "where are my passwords?" into something considerably more useful: *"who is asking for my data, what exactly are they asking for, and what precisely did I hand over?"*

## The Policy Engine

Re-authorizing every field on every site would make the Firewall unusable. The **Policy Engine** holds user-defined default rules per field type so the user is interrupted only when a request falls **outside** their standing policy.

Resolution order, per field: safe mode (always Ask) → a rule scoped to that origin → a global rule for that field type → the baseline below. A field that looks optional and has no stored rule resolves to Deny. A field that looks required (the `required` attribute, `aria-required` or an asterisk in its label) and has no stored rule never starts on Deny: the baseline asks, and the popup starts it on the default behaviour's answer, a generated one where that would be Deny, or a blank picker on a safe-mode site, or for National ID when the default is Real ([ADR-027](adr/ADR-027-default-behaviour.md)). A stored rule for National ID can be Generated, ID or Nothing; a Real rule is clamped to Ask ([ADR-032](adr/ADR-032-fake-national-id.md)). Global rules are editable per field in the Dashboard's Personal Data tab. Per-origin rules exist in the engine and the messages (`SET_POLICY`), but no UI creates them yet.

The baseline, from `PERSONAL_DATA_FIELD_DEFAULT_ACTION` in `shared/vault-schema.ts`:

| Field | Classification | Baseline |
|---|---|---|
| Email | Private | Alias once addy.io or SimpleLogin is connected, otherwise Ask |
| First name, last name, birth date, gender | Sensitive | Ask |
| Phone | Sensitive | Ask |
| Street, number, complement, postal code | Sensitive | Ask |
| Website, city, company, job title | Private | Ask |
| State, country | Public | Ask |
| National ID (CPF) | Sensitive | Ask (the planned "+ biometric" gate does not exist) |

Language and official-document fields appeared in the original design table. None of them is a stored field today.

A user can in principle set rules per site, e.g. *"this shopping site may receive name + address, but never CPF."* Rules for a whole category of sites ("shopping sites") are planned, not implemented. Once a policy exists for a field/site combination, the flow collapses to:

```text
Site
 ↓
Identity Firewall
 ↓
Policies
 ↓
Automatic decision — only asks what falls outside the rules
```

Field sensitivity classification itself (what makes a field Public vs. Private vs. Sensitive) is owned by [data-model.md](data-model.md); the Policy Engine consumes that classification to decide default behavior.

## Sensitivity-based authorization levels (planned)

**Planned, not implemented.** The code classifies each field by sensitivity (public / private / sensitive) and the sensitivity drives the Policy Engine's defaults, but no authorization gate exists: no PIN, no biometric prompt, and no scope bundles. Biometric authorization is Part B of Phase 7 in [roadmap.md](roadmap.md). The only access control on the vault today is unlocking it with a passkey or passphrase, plus auto-lock.

The design ties every disclosure decision to an authorization level (classification table itself lives in [data-model.md](data-model.md)):

| Level | Name | Authorization required | Examples |
|---|---|---|---|
| 🟢 0 | Public | None | language, country, preferences |
| 🟡 1 | Private | PIN / device | real email, phone |
| 🟠 2 | Sensitive | Biometric (fingerprint/face) | full name, CPF, address |
| 🔴 3 | Highly sensitive | Biometric + possibly another factor | official documents, financial data, official identity |

### Scoped authorization bundles (planned)

Selective-disclosure scopes are Phase 13 territory and bundles like the ones below are not implemented. Rather than prompting for biometrics field-by-field, the design groups fields into named **scopes** the user authorizes as a bundle:

```text
Scope: identity.basic
  name
  email
  country
  language
```

```text
Scope: identity.financial
  CPF
  bank information
  address
```

`identity.basic` requires a lighter touch; `identity.financial` demands the stronger authorization appropriate to Level 2/3 data. This keeps the UX from becoming a wall of individual biometric prompts while still keeping high-sensitivity data behind a meaningfully stronger gate. See [biometric-model.md](biometric-model.md) for how the authorization ceremony itself works.

## This system does not provide anonymity

This is the single most important thing to be honest about, and it is stated here as plainly as possible:

> **Identity Firewall protects account and identity data. It does not make the user anonymous.**

Depending on the site and connection, the following remain visible regardless of anything this product does:

- IP address;
- approximate location derived from IP;
- user-agent / browser;
- operating system;
- language / timezone;
- cookies and tracking identifiers;
- browser fingerprinting;
- screen resolution;
- browsing behavior;
- DNS queries (depending on configuration);
- network-level metadata (e.g. WebRTC leaks).

In short: **Identity Privacy ≠ Network Privacy ≠ Browser Privacy.** These are different problems solved by different tools, and conflating them in how the product describes itself would be dishonest.

### The Privacy Stack

Identity Firewall is one layer in a stack, not a replacement for the other layers:

```text
                    INTERNET
                       │
              ┌────────▼────────┐
              │ Network Privacy │
              │ VPN / Tor       │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ Browser Privacy │
              │ Firefox/Brave   │
              │ uBlock/etc.     │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ Identity Layer  │
              │  (this project) │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ Device Security │
              │ OS / encryption │
              └─────────────────┘
```

- **Network Privacy** (VPN/Tor) — hides the IP from the site (VPN shifts trust to the VPN provider; Tor gives much stronger network anonymization with speed/compatibility trade-offs).
- **Browser Privacy** (hardened browser, ad/tracker blocking) — reduces fingerprinting, trackers, and cookies.
- **Identity Layer** (this project) — identity, credentials, authorization, and data minimization per service.
- **Device Security** (OS/encryption) — protects the keys if the device itself is compromised or stolen (see [threat-model.md](threat-model.md), Attacker D).

Each layer solves a distinct problem. A direct consequence for scope: **this project must never try to also become a VPN, a browser, an antivirus, or a general-purpose Identity Provider.** The boundary is:

> We control what a site knows about your **identity**. Other tools control what it knows about your **connection** and your **device**.

### Privacy Status (planned)

**Not implemented, and unscheduled.** No Privacy Status view exists, and the percentages below were never computed from anything; they are an illustration. The Privacy Score idea was dropped from Phase 6 (see [roadmap.md](roadmap.md)). Rather than implying blanket protection, the idea was a per-site, per-layer honesty check:

```text
IDENTITY       ██████████ 100%
CREDENTIALS    ██████████ 100%
TRACKING       ███░░░░░░░  30%
NETWORK        ██░░░░░░░░  20%
DEVICE         ████████░░  80%
```

Paired with plain language such as:

> **You're using a private identity, but your IP is still visible to this site.**

This is deliberately more honest and educational than a flat "you are protected" — the goal is for the user to always know exactly which layers this product covers for a given site, and which ones it does not.
