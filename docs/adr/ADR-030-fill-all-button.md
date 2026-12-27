# ADR-030: A button at the top of a form that fills what the popup would preselect

## Status

Accepted.

## Context

[ADR-029](ADR-029-in-page-buttons.md) put a button beside each field, and each one fills a single
field after two clicks. To fill a whole form the user had to open the popup, which does not list a
form the page added after it loaded. The popup's picker already holds a good answer for every
field (the Policy Engine's, then the default behaviour of [ADR-027](ADR-027-default-behaviour.md)),
so one click on the form can use it.

## Decision

1. **Drawing.** For each form with a field background recognises, the content script draws one
   **Fill with ID Firewall** button above the form's top left corner, in the same closed shadow
   root as the per-field buttons and with the same inline `!important` styling. With no room
   above the form (it starts at the top of the page) it sits in the form's top right corner. It
   follows the form on every animation frame and is hidden while the form is not rendered. While
   the vault is locked it appears too, and its click only asks the user to unlock.
2. **What is filled.** `IN_PAGE_FILL_ALL` carries the form as it is now. Background accepts it
   under the same sender checks as `IN_PAGE_FILL` (a content script in the top frame of a tab on
   that origin), classifies the form again and picks, per field, what the popup would preselect:
   - the Policy Engine's answer when it is not Ask, for that field and its required status;
   - otherwise the default behaviour's answer, where Ask leaves the field alone.
   Deny and Ask fill nothing. **A field whose answer is Real is left empty** and listed in the
   report with a note to use the toolbar button (ADR-029 decision 5). Real counts as that answer
   whether or not a value is saved, so what the button writes and lists does not tell the page what
   is saved; unlike the popup, a required field whose default is Real and has nothing stored does
   not fall back to a fake value. A national ID is filled with a fake value like any other field,
   never with its real one ([ADR-032](ADR-032-fake-national-id.md)). On a safe-mode site the engine answers Ask for every field and nothing is filled.
   An optional field keeps the built-in Deny. The other values are worked out and relayed with
   the same code as the popup's Submit, as a fill the user asked for. Custom fields are not looked
   at (ADR-029 decision 2).
3. **What counts as the user's click.** One click on the button, acted on only if `event.isTrusted`
   and the button has been drawn as put (ADR-029 decision 3: host untouched, same position and
   size, visible and on top) for 500 ms. There is no menu in between, so the 500 ms the menu would have
   needed does not apply. Each field is checked again by the page-side fill, which writes only
   into visible fields and only while the page is still on the message's origin.
4. **The report.** The reply carries field labels only, never a value. The content script lists, in
   the panel that opens under the button: what was filled; what failed (chosen but not written
   because the field was hidden or covered, the page changed, or the alias could not be obtained,
   with the reason); the fields left empty because their answer is real data; and the other
   required fields it did not fill, which the user must fill by hand. Neither of the last two
   lists a field that is disabled, or already ticked, chosen or typed into: the content script
   says which those are (`settled`), never what they hold.
5. **Recorded like a popup fill.** The Privacy Ledger gets one entry for the form: every recognised
   field requested, and only what the page really took as disclosed with its answer. Logs hold
   counts, never labels or values.
6. **Unchanged.** Stored rules and the default behaviour apply here because the user clicked a
   button whose whole purpose is to apply them. Nothing is filled without a click: the automatic
   fill, the "Fill real data automatically" toggle and Safe Mode are as they were.

## Consequences

- **One click fills many fields, with fake values and aliases only.** A page that gets the form's
  button pressed without the user meaning it (ADR-029's residual risks) receives the fake values
  and aliases the user's rules would have put there, and no real data.
- **The fill is not shown first.** The report afterwards, the page's own fields and the ledger show
  what happened.
- **Layout.** The button can cover part of what is above the form, or, when there is no room above,
  something in its top right corner. A form in a top-layer `<dialog>` or popover covers it.
- ADR-029's other residual risks apply to this button too.
