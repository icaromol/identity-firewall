# ADR-032: A national ID can be faked; its real value is never automatic

## Status

Accepted. Amends [ADR-020](ADR-020-autofill-visible-only-real-needs-click.md), [ADR-025](ADR-025-full-profile.md), [ADR-027](ADR-027-default-behaviour.md), [ADR-029](ADR-029-in-page-buttons.md) and [ADR-030](ADR-030-fill-all-button.md).

## Context

National ID was its own sensitivity class, "Highly sensitive": it offered only Real or Nothing, was never preselected, had no choice in the buttons on the page and was skipped by "Fill with ID Firewall". The extension is also used by developers to test their own applications, where a made-up document number is exactly what is wanted, and the class left them typing it by hand.

## Decision

- The "Highly sensitive" level and its label are removed. National ID is `sensitive`, like a name or a phone.
- It offers Real, Fake and Nothing, in the popup, in the rules, in the buttons beside the fields and in the form button, and the default behaviour may preselect Fake. There is no alias for it: aliases are for e-mail.
- The fake value is CPF-shaped test data, derived per site like the other Synthetic values ([ADR-016](ADR-016-deterministic-synthetic-values.md)): `000.NNN.NNN-DD`, with both check digits correct, so it passes CPF validation. A repeated sequence (`000.000.000-00`) is never produced. A valid number may coincide with a real person's CPF: it is for testing your own applications.
- What stays, through `NEVER_AUTO_REAL_FIELDS` in `shared/vault-schema.ts`: the real value is never filled automatically, not even with a Real rule and "Fill real data automatically" on, and the default behaviour never preselects it. No button in the page writes it, as with every real value. Invisible fields are never filled, and Safe Mode is unchanged.

## Consequences

- A site or an application that validates CPF check digits accepts the fake value, which is what testing needs. The price is that the number may belong to a real person, so do not send it to anyone else's service as if it identified you.
- A Fake rule now fills a national ID on page load without a click, like any other fake value.
- On a safe-mode site nothing is filled or preselected automatically, but the button beside the field offers Fake there, as it does for every other field: the click is the user's choice.
