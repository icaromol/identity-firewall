# ADR-027: A default behaviour only preselects, and never fills by itself

## Status

Accepted.

## Context

A field that no rule answers used to start on Deny in the popup, whatever the user preferred. Someone who almost always wants a fake value, or an e-mail alias, had to change every picker on every form.

## Decision

- The vault index holds one profile setting, `defaultBehaviour`: `aliasAndFake` (the default: an alias for e-mail, a Synthetic value for every other field), `real`, `ask` or `deny`. It lives in the index tier ([ADR-015](ADR-015-three-tier-vault-storage.md)), so a backup carries it. `SET_DEFAULT_BEHAVIOUR` writes it, from an extension page only, and the Dashboard's Configuration tab offers it.
- It decides only what the popup **preselects**, and only for a field the Policy Engine left at Ask. `GET_PENDING_REQUEST` returns it per field type as `defaultActions`, beside `resolvedActions`. `resolvePolicy` and the automatic path never read it, so it cannot cause a fill: the user still presses Submit, and a Real value still needs that click.
- A stored rule always wins, global or for the site, including a rule that says Ask. The real value of a national ID is never preselected ([ADR-032](ADR-032-fake-national-id.md)), and nothing is preselected with a disclosure on a safe-mode site: an optional one keeps the starting Deny, a required one starts with a blank picker, so it asks visibly. A field the Policy Engine already resolves, such as an optional field, keeps its built-in answer.
- Ask leaves the picker blank. If the preselected response is not offered (Real with nothing stored), an optional field starts on Deny.
- A required field with a known type never starts on Deny. Required means the `required` attribute, `aria-required="true"` or an asterisk in the field's label. Where the setting is Deny, or its answer is not offered, a required field starts on the Alias and fake answer instead; a required field whose rule says Ask, or whose parts are answered differently, starts blank. The built-in baseline asks for every field (the phone used to be denied), so no required field is denied without a rule. A required field that is not recognised, or that has nothing but Deny to answer with (a custom field on a dropdown that offers no such option), is listed in the popup under "Fill by hand" with its label.
- If the e-mail alias cannot be obtained when the user presses Submit, the other fields are still filled, the e-mail stays empty and the popup shows the reason, as before.
- When a backup is merged into an existing vault ([ADR-024](ADR-024-backup-import-merge.md)), this device keeps its own setting. A restore into a new vault takes the backup's.

## Consequences

- The default setting protects the user from nothing the rules did not already protect from: it changes what a click discloses, not what the extension does without one.
- A vault or backup written before this setting existed opens with `aliasAndFake`, the same way `submissionHistory` is defaulted.
