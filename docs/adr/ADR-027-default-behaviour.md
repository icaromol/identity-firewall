# ADR-027: A default behaviour only preselects, and never fills by itself

## Status

Accepted.

## Context

A field that no rule answers used to start on Deny in the popup, whatever the user preferred. Someone who almost always wants a fake value, or an e-mail alias, had to change every picker on every form.

## Decision

- The vault index holds one profile setting, `defaultBehaviour`: `aliasAndFake` (the default: an alias for e-mail, a Synthetic value for every other field), `real`, `ask` or `deny`. It lives in the index tier ([ADR-015](ADR-015-three-tier-vault-storage.md)), so a backup carries it. `SET_DEFAULT_BEHAVIOUR` writes it, from an extension page only, and the Dashboard's Configuration tab offers it.
- It decides only what the popup **preselects**, and only for a field the Policy Engine left at Ask. `GET_PENDING_REQUEST` returns it per field type as `defaultActions`, beside `resolvedActions`. `resolvePolicy` and the automatic path never read it, so it cannot cause a fill: the user still presses Submit, and a Real value still needs that click.
- A stored rule always wins, global or for the site, including a rule that says Ask. Nothing is preselected with a disclosure for a highly sensitive field (national ID) or on a safe-mode site: those keep the starting Deny. A field the Policy Engine already resolves, such as an optional field or the phone, keeps its built-in answer.
- Ask leaves the picker blank. If the preselected response is not offered (Real with nothing stored), the field starts on Deny.
- If the e-mail alias cannot be obtained when the user presses Submit, the other fields are still filled, the e-mail stays empty and the popup shows the reason, as before.
- When a backup is merged into an existing vault ([ADR-024](ADR-024-backup-import-merge.md)), this device keeps its own setting. A restore into a new vault takes the backup's.

## Consequences

- The default setting protects the user from nothing the rules did not already protect from: it changes what a click discloses, not what the extension does without one.
- A vault or backup written before this setting existed opens with `aliasAndFake`, the same way `submissionHistory` is defaulted.
