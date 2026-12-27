# ADR-026: Custom fields are user-named, sensitive and never chosen automatically

## Status

Accepted.

## Context

The seventeen profile fields of [ADR-025](ADR-025-full-profile.md) do not cover everything a form asks for: a passport number, a mother's name, a membership ID. The user needs to store such a value under a name of their own and have the extension offer it, without the project guessing what it means.

## Decision

- A custom field is a `label` and a `value`, with a random `id` that never changes. They live in the personal-data tier ([ADR-015](ADR-015-three-tier-vault-storage.md)) as `PersonalData.customFields` (label up to 100 characters, value up to 1000; at most 100 can be added by hand and a new label must be unique ignoring case, but joining two vaults keeps every field of both, past 100 and with repeated labels). Nothing else changes about how that tier is encrypted. `SET_PERSONAL_DATA` cannot write them: `SAVE_CUSTOM_FIELD` and `DELETE_CUSTOM_FIELD` can, from an extension page only.
- A form field matches a custom field when all the words of the label appear in the field's own label, name or id (case, accents and a possessive `'s` ignored, so "Mother's name" matches `mother_name`). The longest matching label wins. A custom match wins over a profile match, so `mother_name` is not offered the user's own name. Password, hidden, file, button, checkbox and radio fields never match.
- A matched field is classified with no `fieldType`, a `customField` (`id` and `label`) and sensitivity `sensitive`. Matching runs on the forms the background already holds, with the custom fields read from the vault when the answer is asked for, so a form detected while the vault was locked is still matched.
- A custom field is never chosen automatically. It always counts as an Ask, ignores every policy rule and "Fill real data automatically", and holds back the other fields of its form from automatic filling, like any field that asks. Its only answers are Real and Deny: never Synthetic or an alias, since the extension cannot invent a value it does not understand. The popup starts it on Deny, or with a blank picker when the form requires it. A dropdown takes the option that matches the value, and nothing when none does.
- The Privacy Ledger entry records the **labels** of the custom fields that were written (`customFields`), never a value. Logs hold the decision only. The submission history already records the page's own label of each field the extension filled.
- Backup, merge and resolve-differences treat each custom field as its own item, keyed by its `id` (`["custom", id]` in the change stamps). Two devices that edit the same field differ on that item only, a rename is a change of the same item, and a deletion carries to the other device like any other deletion. The summary of a difference shows the label and the value, as it does for the profile.

## Consequences

- A custom field has no default action and no rule: the Dashboard shows no policy dropdown for it. Automatic answers for custom values are not possible by design.
- A form detected while the vault is locked asks about nothing, as before. Custom fields only appear in the popup once it is unlocked.
- The "Who knows what about me" tab does not list custom fields: the ledger keeps their labels, but that view is built from profile types.
- Two custom fields created separately on two devices with the same label are two items; matching uses whichever is longer and, when equal, the first.
