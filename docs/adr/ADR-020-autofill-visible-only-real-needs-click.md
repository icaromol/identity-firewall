# ADR-020: Autofill only fields that pass a visibility check; real data needs a click

## Status
Accepted

## Context
With a global `real` policy, fields hidden with `display:none` or `left:-9999px` were filled on page load, with no click, and the page's scripts could read the value. That breaks "explicit consent" and "minimization".

A first version listed the ways a field can be hidden and measured clipping by hand. Review kept finding ways around it (`contain: paint`, containing blocks created by `will-change` or `translate`, a form field named `parentElement`): there is always one more CSS property.

## Decision
1. Before writing to a field, on automatic and click-driven fills alike, the content script asks the browser whether it is visible and skips it if in doubt. All of these must hold when the check runs:
   - `checkVisibility()`, including opacity and `visibility`;
   - at five points of the field, `elementFromPoint` returns the field itself, and for a field in a shadow tree each host outward is also on top there (Firefox's shadow root hit test leaves out what covers it from outside) (so it is on screen, not clipped, not covered, not turned away);
   - it is at least 8x8 px on screen;
   - the opacity of the field and its ancestors multiplies to at least 0.1, and none of them has a `mask-image`, a `-webkit-mask-box-image` or a `filter` other than `drop-shadow`.
   All fields of one form are checked before the first of them is written, so a listener that runs on one of those writes does not change which fields of that form were approved. This does not reach across forms (see Consequences).
2. A fill the user asked for may scroll the field into view first. Boxes the user cannot scroll (`overflow: hidden`, a locked page) are put back, and the page is never scrolled sideways, before the check runs.
3. DOM properties of ancestors and of the document are read through the prototype getters, because a `<form>` field or a named element can shadow them.
4. A `real` value is filled only after a click. Synthetic and alias values may be automatic. An opt-in setting (off by default) allows automatic `real` fills; a real national ID is never automatic ([ADR-032](ADR-032-fake-national-id.md)).
5. The Privacy Ledger records as disclosed only what the content script reports having written.

## Consequences
- A field that is only reachable by scrolling is not filled automatically. A click on Submit or Fill scrolls to it.
- Some legitimate fields are not filled, because the check rejects on doubt: one only partly on screen or partly covered at a sample point (a floating label or a badge over the input, a sticky header); one further to the side than the viewport; one inside a container with a `filter` (some dark modes and transitions), a `mask-image` or a `-webkit-mask-box-image`; a custom control drawn over a transparent or tiny native input.
- The visibility tests run in Chrome. Firefox has its own browser tests (`pnpm test:firefox`), which CI also runs.
- Visibility is what the browser can answer, not proof that a person sees the field. Still filled: a field under an opaque overlay that has `pointer-events: none` or `inert` (hit testing looks through it); a field painted over by a neighbour's `box-shadow` or `outline`; a field that `mix-blend-mode` blends into its background; text, border and background in the page's colour; a small but real field (8x8 px) or a faint one (opacity 0.1); a cover that leaves the five sample points free; a field hidden after it was checked, whether before it is written (by a listener on an earlier field's write) or after.
- Known attack across two forms: the checks run per form and forms are filled one after another. A listener on a write to the first form can reveal a hidden field in a second form just in time for its check, and hide it again afterwards.
- Known attack on load: a page can show a field for about 30 ms while it loads, long enough for it to pass the check and be filled, then hide it.
- So a malicious site can capture what is filled without the user seeing it. With the opt-in of point 4 on, that includes `real` values, with no click. This risk is accepted: the check is not extended, the setting stays off by default and its description warns about it.
