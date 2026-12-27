# ADR-029: Buttons beside each field, drawn in a closed shadow root

## Status

Accepted.

## Context

Until now every choice was made in the toolbar popup, and the page was scanned once after it
loaded, so a form rendered later by the page's script had no answer at all. Password managers
solve both with a small control drawn beside the field. Drawing inside a hostile page is a new
attack surface: the page can style what the extension draws, read it, click it from its own
scripts, cover it, or slide it under the pointer just before the user clicks. A value must still
only leave the vault after the user's own click on a choice they could see
([ADR-020](ADR-020-autofill-visible-only-real-needs-click.md)).

## Decision

1. **Drawing.** The content script draws one small button (Lucide's shield-check icon, as
   inline SVG) beside each field background recognises: to the right of the field, or above its
   right end when the right side is off screen. All buttons and menus live in one
   `<identity-firewall>` element appended to `<html>`, fixed, at the highest `z-index`, holding
   a **closed** shadow root. Every style is set inline with `!important` through the CSSOM
   (`all: initial` on the host), so page rules cannot win over it and no `style-src` policy
   applies. The button follows its field on every animation frame.
2. **What is shown.** `GET_IN_PAGE_FIELDS` sends background the forms' structure, the same
   structure `FORM_DETECTED` sends. Background answers with the vault's state and, per field, the
   choices it allows out of **Real**, **Alias** and **Fake** (Synthetic), from the same
   availability rules as the popup. Alias is offered only once addy.io is connected or the site
   already has an alias. Deny is not a choice: not clicking leaves the field alone.
   - No vault: nothing is drawn.
   - Locked: every field recognised without the vault gets a button (custom fields need the
     vault, so they appear after unlocking); its menu asks the user to unlock from the toolbar
     button.
   - A field with nothing to offer (a national ID with no stored value) gets no button.
   - The menu holds labels only. No value, not even a masked one, is ever in the page.
3. **What counts as the user's click.** A click on the button, then on a choice, is acted on only
   if all of these hold:
   - `event.isTrusted`;
   - the button is where the extension put it (its real box equals the computed one, so moving
     or transforming the host is caught) and has not moved for 500 ms;
   - the ADR-020 visibility check passes on the button and on the clicked choice, with the hit
     test run inside the shadow root;
   - for the choice, the menu has been open for 500 ms. A button that moves closes its menu.
   The menu is then closed and the field itself must pass the visibility check.
4. **The fill.** `IN_PAGE_FILL` carries the form's structure as it is now, the field's key and the
   choice. Background accepts it, and `GET_IN_PAGE_FIELDS`, only when the browser's sender
   record shows a tab, the top frame and a URL on the message's origin. It classifies the form
   again, refuses a choice the field does not offer, works out the one value with the same code
   as the popup's Submit, and relays it with `AUTOFILL_FIELDS` to that tab, as a fill the user
   asked for. The content script writes it only if its page is still on that origin and the
   field passes the check again.
5. **Recorded like a popup fill.** The Privacy Ledger gets an entry for that one field: requested,
   disclosed with the answer if it was written, denied if the alias could not be obtained. A value
   written this way counts as filled by the extension in the record of submitted fields.
6. **Forms added later.** A `MutationObserver` re-asks background at most every 500 ms when the
   page changes, and the buttons are asked again when the window gets focus (the vault may have
   been unlocked meanwhile). The popup and the automatic fill still use the scan at load only.
7. **Rules.** A choice here is the user's explicit click, like Submit in the popup, so stored
   rules and the default behaviour do not change what it offers. Nothing is filled automatically
   by this path: the automatic fill, the "Fill real data automatically" toggle, Safe Mode and the
   handling of national ID are unchanged.

8. **Fill the whole form.** The button at the top of a form is [ADR-030](ADR-030-fill-all-button.md).

## Consequences

Residual risks, accepted:

- **A page can detect the extension.** It sees the `<identity-firewall>` element, where its buttons
  are (so which of its fields were recognised) and that a click landed on it. It cannot see into
  the closed shadow root, but it can remove or restyle the host, which only stops the buttons
  from working.
- **Covers that hit testing looks through.** An overlay with `pointer-events: none` or `inert`
  over the button or the menu (a fake label over a choice, say) passes the check, as it does for
  fields in ADR-020. The user can be misled about what they click, but it still takes two real
  clicks on the extension's own controls, each at least 500 ms after they settled.
- **Clickjacking with patience.** A page can move a field, and its button, under the pointer
  more than 500 ms before an expected click. The menu then still needs a second click.
- **ADR-020's limits apply to the field.** The page can hide the field after the check, or keep
  it in a state the check accepts but a person does not see.
- **Layout.** A button can cover a little of what is beside the field, a neighbouring field
  included, which that field's own visibility check may then reject. A field clipped by a
  scrolling box still shows its button outside the box. A form in a top-layer `<dialog>` or
  popover covers the buttons, so they do nothing there. A click within 500 ms of a scroll is
  ignored. The buttons come last in the keyboard tab order.
- **Tests.** The browser tests run a hostile page in Chromium; Firefox has one Selenium case.
