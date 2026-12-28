# ADR-033: One interface for alias providers

## Status
Accepted. Refines [ADR-023](ADR-023-addy-email-aliases.md), which had no provider interface.

## Context
ADR-023 wired the alias flow straight to addy.io: the handler, storage, messages, store and vault schema all named it. A second service (SimpleLogin) would have meant copying each of those places. The alias record already carried a `provider` name; the rest did not.

## Decision
- **A small interface**, `AliasProvider` in `background/alias/provider.ts`: check the account on connect, find, create, get and disable an alias, plus the provider's host permission and its Firefox data permissions. One file per provider under `background/alias/`; `addy.ts` is the first.
- **Static facts in `shared/aliasProviders.ts`** (label, host, origins, data collection, sign-up and key URLs), so the manifest, the store and the UI read them without loading the provider's code. The manifest lists every provider's host as optional; a build asks for none of them until the user connects that provider.
- **One active provider at a time.** `aliasProviderConfig.provider` says which; connecting one removes the others' permissions, disconnecting removes all.
- **Neutral names where the connected provider is meant**: `ALIAS_STATUS`, `ALIAS_CONNECT` (which carries the provider name), `ALIAS_DISCONNECT`, the `aliasProvider` merge item and stamp key.
- **The stored alias records its provider** (as before). A backup import or merge treats two aliases or two provider configs of different providers as different. An alias can only be read or disabled through the provider that made it; with another connected, the user is told to connect the first again.
- **The user picks the service in the connect box**, with that service's sign-up and key links and its own notes. Picking the other service while one is connected says that connecting it disconnects the first; the first stays connected until the new key is accepted. Aliases already made stay listed with their service and keep filling; disabling one needs its service connected again.
- When one provider replaces another, only the old origin is removed: the Firefox data collection permissions are shared, so they are given up only on disconnect.
- No migration: there are no users yet, so the old `addy` merge item name is simply gone.

## Consequences
- Adding a provider is one file plus an entry in `shared/aliasProviders.ts` and the registry in `provider.ts`.
- The rules of ADR-023 hold for every provider: the API key never leaves the background and the vault, no host is called before the user connects that service, and a failed alias leaves the field empty, never the real e-mail.
- Self-hosted server URLs stay out of scope.
