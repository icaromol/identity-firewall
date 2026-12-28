# ADR-023: E-mail aliases through the user's own addy.io account

## Status
Accepted.

## Context
The "alias" answer existed in the design (ADR-007 already allowed a third party the user chooses) but no provider was connected. The research note compared SimpleLogin and addy.io. SimpleLogin's free plan stops at 10 aliases; addy.io's free plan has unlimited standard aliases on the user's username subdomain, and its API creates them.

## Decision
- **addy.io only** (the exclusivity is superseded by [ADR-033](ADR-033-alias-provider-interface.md) and [ADR-034](ADR-034-alias-provider-permissions-and-disclosure.md), which add SimpleLogin). No SimpleLogin, no self-hosted URL. (The code now sits behind one provider interface: [ADR-033](ADR-033-alias-provider-interface.md).) Each user connects their own account by pasting an API key, when an alias is first needed or in Configuration.
- **First network calls.** `https://app.addy.io` is an optional host permission, requested by an "Authorise access to app.addy.io" button, the first of two steps; the API key field stays disabled until it is granted. Nothing else is contacted. Requests are made by the background only, without cookies, and do not follow redirects.
- **The key lives in the encrypted vault index**, so it is in backups too. It is never logged, and error messages carry neither it nor a response body.
- **Only a click creates an alias.** A page load never calls addy.io. It may fill an alias the site already has; otherwise the field waits for Submit in the popup.
- **One alias per site (origin)**, stored in that site's encrypted payload. Creation goes through one queue, so repeated clicks find the first result. Before creating, the extension looks for an active alias with the site's exact description, so a lost reply or a lock in between does not leave a second one.
- **Standard aliases on the username subdomain** (`format: random_characters`): the only unlimited kind on the free plan. Sites can link such addresses to each other by the subdomain; the interface and the docs say so.
- **No fallback.** Any failure (limit, bad key, offline) leaves the e-mail field unfilled and the popup shows why. The other approved fields are still filled. The real e-mail is never filled in its place. (The first version rejected the whole submit: one failing e-mail field left the entire form empty.) A vault locked during the request still rejects the submit, since nothing could be recorded.
- **Disable, not delete**, from the Dashboard. A disabled alias is not filled and not replaced; enabling it on addy.io makes a later click use it again.

## Consequences
- addy.io learns the address of every site an alias is created for (sent as the alias description) and, as the mail provider, sees the mail it forwards.
- The extension is no longer free of network requests. The Firefox data-collection declaration has to reflect this before a store listing.
- An alias deleted or disabled on addy.io's site is not noticed: the stored copy keeps being filled. The Dashboard shows the local state and does not check addy.io; only addy.io's site shows that the alias was disabled.
- Changing addy.io accounts keeps the old aliases in the vault; they cannot be disabled from the new account.
