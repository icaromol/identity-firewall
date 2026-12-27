# ADR-021: Submitted forms are recorded by label and data type, never by value

## Status
Accepted

## Context
The user wants to see what was sent to each site, and to answer "which sites have my data, and which data": each field's name and kind, when, and whether the extension filled it or the user typed it. That includes what was typed by hand on sites the extension never filled. The values would turn the history into a second copy of everything the user ever sent.

## Decision
- On `submit`, the content script reports only `{ label, filledByExtension, dataType }` per field that carries data (disabled, hidden, button, empty and unchecked fields are left out). No value leaves the page for this.
- `dataType` is one of the personal-data types (the seventeen profile fields, such as first name, e-mail, phone, national ID or postal code; a full-name or single address field counts as its first part) or `null`, decided by the same classifier that fills forms, from the field's type, name, id, autocomplete hint and label. Passwords, checkboxes and radios are always `null`.
- A site the extension has filled keeps every field sent. Any other site keeps only fields with a data type, and nothing when a form has none.
- The Dashboard joins this record with the Privacy Ledger. A site has real data of a type if the extension filled the real value (or a saved login), or the user typed into a field of that type and sent it. Typed values are not compared with the stored ones. Entries written before `dataType` existed show as unknown and count as neither real nor fake.
- The label is untrusted page text: plain, at most 80 characters. It is read the first time the field is seen; markup that can hold a value is skipped; a radio is named by its group.
- Sites echo user data into labels, so two filters apply:
  - Any label has e-mail addresses, numbers of 5 or more digits (with or without separators) and masked numbers (`****4321`) replaced by `…`. The content script does it and the background does it again, whatever the sender.
  - A label that repeats the start (16 characters, ignoring case and punctuation) of a value typed or chosen in the same form, or already sent from the same page load, is replaced by `(label hidden)`. Two-character values count only as whole words; single characters, checkboxes and radios are not compared.
- Entries live in the vault index next to the Privacy Ledger (encrypted, included in backups), at most 500 per origin; over the limit the oldest go first, except the newest entry of each data type typed and each filled by the extension. A setting turns recording off, on every site.
- While the vault is locked, entries wait in `storage.session` and are written on the next unlock.
- The Dashboard deletes one site's records or all of them: Privacy Ledger entries and submitted-field entries, including any still waiting in `storage.session`. Firewall rules, Safe Mode choices and saved logins are separate and stay; a saved login is deleted on its own. Deleting needs the vault unlocked, is accepted only from the extension's own pages (a content script is refused), and runs in the same queue as the appends, so a concurrent submission is not lost.

## Consequences
- The vault now lists sites the extension never filled, where personal data was typed. The number of sites is not capped, but each site keeps at most 500 entries: the oldest go first, with the exception above for the newest entry of each data type typed and each filled by the extension.
- The type is a guess from the page's markup. A field called `product_name` counts as a name; a phone field with an unrecognizable name is missed. A value the site itself prefilled, or one a password manager filled, counts as typed.
- A checkbox being listed implies it was checked.
- Deleting is local: the site keeps what it received, and earlier backup files keep what was deleted. A site whose records were deleted counts as never filled until the extension fills it again.
- Submissions that never fire a `submit` event, or happen with the vault locked in a browser session that ends before an unlock, are not recorded.
- The filters are not a guarantee. What can still be recorded: a proper name, address or other short text that the site writes into a label on a new page load, or that was never sent from this page; a number of 4 digits or fewer in the same situation; a value the page rewrites (abbreviated, translated, partly masked, or cut by the 80-character limit) so that it no longer matches. The page already has that data, but it then sits in the history and in backups.
- The filters also lose information: some ordinary labels show `…` or `(label hidden)`.
