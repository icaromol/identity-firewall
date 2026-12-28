# ADR-034: Permissions and disclosure for more than one alias provider

## Status
Accepted. Refines [ADR-023](ADR-023-addy-email-aliases.md) and [ADR-033](ADR-033-alias-provider-interface.md).

## Context
With SimpleLogin next to addy.io, the privacy policy, the store drafts and the website had to stop saying that addy.io is the only host the extension talks to. The choice of how to ask for access, and what to declare to the stores, affects what the user is told and what a reviewer sees.

## Decision
- **One optional host permission per provider**, never a shared or wildcard one. `https://app.addy.io/*` and `https://app.simplelogin.io/*` are each requested only when the user chooses that service and presses Authorise. These alias API permissions never cover all sites; separately, the content script has access to every `http` and `https` page, to detect and fill forms.
- **One connected service at a time.** Alias requests go only to it, except that connecting calls the chosen service to check the key before it is connected, even if the key is then rejected. Connecting one gives up the other's origin.
- **Self-hosted servers are out of scope.** The hosts are fixed in `shared/aliasProviders.ts`; the stored `baseUrl` is not used to reach a server.
- **Declared data is the union, and it is the same for both:** `authenticationInfo` (the API key) and `browsingActivity` (the site address, saved as the alias description or note). The Firefox `optional` list does not change when a provider is added unless a provider sends something else.
- **One source for the hosts.** The manifest, the permission request and the connect box read `shared/aliasProviders.ts`. `PRIVACY.md` and both store drafts name every host in it, checked by `tests/unit/providerDocs.test.ts`, so a new provider cannot ship with the policy still naming only one.
- **The disclosure says what differs.** addy.io aliases share the account's username subdomain; SimpleLogin aliases use the domain set in the account and its free plan stops at 10 aliases. Each service's own terms are linked, not restated.
- **Credit for the reference.** The SimpleLogin client was written from SimpleLogin's published API, with the MIT-licensed Aliasfill extension as a reference for the calls. No code was copied; its notice is in [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).

## Consequences
- Adding a third provider means a new host in `shared/aliasProviders.ts` and a line for it in `PRIVACY.md` and each store draft, or the test fails.
- The first-run statement in the popup is shorter than `PRIVACY.md` and must be kept in step with it by hand.
- The rules of ADR-023 hold: the API key never reaches a content script, a log or an error message, and a failed alias leaves the e-mail field empty, never the real address.
