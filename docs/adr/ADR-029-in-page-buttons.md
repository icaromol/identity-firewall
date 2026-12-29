# ADR-029: Buttons beside each field, drawn in a closed shadow root

## Status

Accepted. Extended by [ADR-037](ADR-037-save-notice-generator-passphrase-hint.md): a button on password fields and the save notice; the form button is now white.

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
   right end when the right side is off screen. All buttons and menus live in one plain `<div>`
   appended to `<html>`, fixed, at the highest `z-index`, holding a **closed** shadow root. It is
   not an element of the extension's own name: a page that had defined that name as a custom
   element would get the closed root back from `attachInternals()`. Every style is set inline with `!important` through the CSSOM
   (`all: initial` on the host), so page rules cannot win over it and no `style-src` policy
   applies. The button follows its field on every animation frame, reading the field or form
   only through the DOM prototypes, since a form's fields can shadow its methods.
2. **What is shown.** `GET_IN_PAGE_FIELDS` sends background the forms' structure, the same
   structure `FORM_DETECTED` sends. Background answers with the vault's state and, per field, the
   choices it allows: **Alias** and **Fake** (Synthetic), and no other. **Real** is not offered in
   the page (decision 5). Custom fields
   ([ADR-026](ADR-026-custom-fields.md)) are left out altogether: they are answered in the popup
   only. Alias is offered only for e-mail, once addy.io is connected or the site already has an
   alias. Deny is not a choice: not clicking leaves the field alone.
   - No vault: nothing is drawn.
   - Locked: every field recognised without the vault gets a button; its menu asks the user to
     unlock from the toolbar button.
   - Every recognised profile field has at least the Fake choice, national ID included
     ([ADR-032](ADR-032-fake-national-id.md)).
   - Nothing here depends on what is saved: the buttons, the choices and the menu are the same
     with an empty vault and a full one.
   - Above the choices the menu names the data they would fill (the profile field, or the parts
     of a joined field), whatever the page calls the field.
   - The menu holds labels only. No value, not even a masked one, is ever in the page.
3. **What counts as the user's click.** A click on the button, then on a choice, is acted on only
   if all of these hold:
   - `event.isTrusted`;
   - the button, and for a choice also the menu's heading and that choice, is **drawn as put**:
     the host is still a child of `<html>` with the style the extension gave it, `<html>` is not
     faded, the element's real box has the computed position **and size**, and the ADR-020
     visibility check passes on it;
   - it has been so for 500 ms. This is measured on every animation frame and again at the click:
     any frame in which it is not drawn as put starts the wait over. A button that moves closes
     its menu.
   The hit test is run in the shadow root and again from the document down to the host, because
   Firefox's shadow root hit test leaves out what covers it from outside. The menu is then closed
   and the field itself must pass the visibility check.
4. **The fill.** `IN_PAGE_FILL` carries the form's structure as it is now, the field's key, the
   data the menu named and the choice. Background accepts it, and `GET_IN_PAGE_FIELDS`, only when
   the browser's sender record shows a tab, the top frame and a URL on the message's origin. It
   classifies the form again, refuses a field that now asks for other data than the menu named (a
   page can rename it while the menu is open) or a choice it does not offer, works out the one
   value with the same code as the popup's Submit and relays it with `AUTOFILL_FIELDS` to that
   tab, as a fill the user asked for. The content script writes it only if its page is still on
   that origin and the field passes the check again.
5. **No real data from the page.** A real value the user asks for is written only from the
   toolbar button's popup, which is the browser's own surface: a page cannot draw over it at will,
   click in it or move it. Background enforces this, not just the menu: the message schema of
   `IN_PAGE_FILL` has no `real` choice, the handler offers none, `IN_PAGE_FILL_ALL` never writes
   one ([ADR-030](ADR-030-fill-all-button.md)), and `SUBMIT_FIELD_DECISIONS`, the popup's Submit,
   is accepted from the extension's own pages only. A confirmation window opened from the page
   was tried and dropped: the page could predict where it opened and lay an always-on-top window
   (document Picture-in-Picture) over it. The automatic fill of
   [ADR-020](ADR-020-autofill-visible-only-real-needs-click.md), with "Fill real data
   automatically" turned on, is not one of these controls and is unchanged.
6. **Recorded like a popup fill.** The Privacy Ledger gets an entry for that one field: requested,
   disclosed with the answer if it was written, denied if the alias could not be obtained. A value
   written this way counts as filled by the extension in the record of submitted fields.
7. **Forms added later.** A `MutationObserver` re-asks background at most every 500 ms when the
   page changes, and the buttons are asked again when the window gets focus (the vault may have
   been unlocked meanwhile). The popup and the automatic fill still use the scan at load only.
8. **Rules.** A choice here is the user's explicit click, like Submit in the popup, so stored
   rules and the default behaviour do not change what it offers. Nothing is filled automatically
   by this path: the automatic fill, the "Fill real data automatically" toggle and Safe Mode are
   unchanged.

9. **Fill the whole form.** The button at the top of a form is [ADR-030](ADR-030-fill-all-button.md).

## Consequences

Residual risks, accepted:

- **A page can detect the extension.** It sees the added `<div>`, where its buttons are (so which
  of its fields were recognised) and that a click landed on it. It cannot see into the closed
  shadow root, but it can remove, move or restyle the host, which only stops the buttons from
  working. A page that keeps `<html>` faded also stops them.
- **The checks on the button can be beaten.** The extension looks once per animation frame and
  at the click, not at what was painted. A page can cover a button or a choice and remove the
  cover between two looks, or remove it as the pointer arrives and keep itself busy for more than
  500 ms so that no frame is looked at (reproduced in Chromium and Firefox). An overlay with
  `pointer-events: none` or `inert` passes the check outright, and a page can move a button under
  the pointer more than 500 ms before an expected click. In all of these the user's click lands
  on a control they did not see. It can write an Alias or a Fake value (one click on the form
  button, two on a field), never a real one. An alias is the site's own address, and the first one
  for a site is created on the user's addy.io account by that click.
- **A custom field's name is not honoured here.** A field the popup would treat as a custom field
  is read by the buttons as whatever profile field it looks like (a custom "Mother name" field may
  be offered a fake full name). The menu names the data.
- **The automatic fill still skips such a field.** With "Fill real data automatically" on, a page
  may notice that a field it expected to be filled was not, because a saved custom field claims
  it. This is not part of the buttons.
- **ADR-020's limits apply to the field.** The page can hide the field after the check, or keep
  it in a state the check accepts but a person does not see.
- **Layout.** A button can cover a little of what is beside the field, a neighbouring field
  included, which that field's own visibility check may then reject. A field clipped by a
  scrolling box still shows its button outside the box. A form in a top-layer `<dialog>` or
  popover covers the buttons, so they do nothing there. A click within 500 ms of a scroll is
  ignored. The buttons come last in the keyboard tab order.
- **Real data is further away.** It takes the toolbar button, and the popup lists only the forms
  found when the page loaded: a form the page added later cannot get real data at all.
- **Tests.** The browser tests run hostile pages in Chromium; Firefox has Selenium cases for the
  host, a scaled wrapper and a button uncovered under the pointer.
