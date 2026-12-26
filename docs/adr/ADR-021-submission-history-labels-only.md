# ADR-021: Submitted forms are recorded by label, never by value

## Status
Accepted

## Context
On a site the extension has filled, the user wants to see what was later sent: each field's name, when, and whether the extension filled it or the user typed it. The values would turn the history into a second copy of everything the user ever sent.

## Decision
- On `submit`, the content script reports only `{ label, filledByExtension }` per field that carries data (disabled, hidden, button, empty and unchecked fields are left out). No value leaves the page for this.
- The label is untrusted page text: plain, at most 80 characters. It is read the first time the field is seen; markup that can hold a value is skipped; a radio is named by its group.
- Sites echo user data into labels, so two filters apply:
  - Any label has e-mail addresses, numbers of 5 or more digits (with or without separators) and masked numbers (`****4321`) replaced by `…`. The content script does it and the background does it again, whatever the sender.
  - A label that repeats the start (16 characters, ignoring case and punctuation) of a value typed or chosen in the same form, or already sent from the same page load, is replaced by `(label hidden)`. Two-character values count only as whole words; single characters, checkboxes and radios are not compared.
- Entries live in the vault index next to the Privacy Ledger (encrypted, included in backups), the last 500 per origin. A setting turns recording off.
- While the vault is locked, entries wait in `storage.session` and are written on the next unlock.

## Consequences
- A checkbox being listed implies it was checked.
- Submissions that never fire a `submit` event, or happen with the vault locked in a browser session that ends before an unlock, are not recorded.
- The filters are not a guarantee. What can still be recorded: a proper name, address or other short text that the site writes into a label on a new page load, or that was never sent from this page; a number of 4 digits or fewer in the same situation; a value the page rewrites (abbreviated, translated, partly masked, or cut by the 80-character limit) so that it no longer matches. The page already has that data, but it then sits in the history and in backups.
- The filters also lose information: some ordinary labels show `…` or `(label hidden)`.
