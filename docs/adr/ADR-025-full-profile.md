# ADR-025: A full profile replaces the six personal-data fields

## Status

Accepted.

## Context

The vault held six personal-data fields: `name`, `email`, `phone`, `nationalId`, `address` and `birthDate`. Real signup forms ask for a first and a last name apart, an address split into street, number, city, state, postal code and country, and often a company and a job title. With one `name` and one `address`, the extension could neither fill those forms nor tell the user what each site learned about each part. Country, state and gender are usually dropdowns, where a free-text value does not fit.

## Decision

- `PersonalData` has seventeen fields: `firstName`, `lastName`, `birthDate`, `nationalId`, `gender`, `email`, `phone`, `website`, `street`, `number`, `complement`, `city`, `state`, `postalCode`, `country`, `company`, `jobTitle`. `name` and `address` no longer exist. The Dashboard groups them as Personal, Contact, Address and Work.
- Each field has a sensitivity (`nationalId` stays highly sensitive), a default action (Ask), a synthetic value generator and a classification from `autocomplete`, name and id, then the visible label, in English and Portuguese.
- `autocomplete` is read first (its last word names the field), then the words of the name and id, and only when those match nothing the words of the visible label. More specific rules come first, so `company_name` is a company and `street_number` a number. A blocker word in the name, id or label rules a match out, so "Business name" and "Where is your business based?" are not the user's name; a checkbox or a radio is never a profile field, so its value is never rewritten.
- A single full-name field holds both names, and a single address field holds the address parts. The classifier reports them as `parts` on the field, with `fieldType` the first. The value is the parts joined (a space for names, a comma for the address). The field is answered automatically only when every part resolves to the same action; otherwise it asks. The ledger records every part it disclosed. `given-name` and `family-name` fields hold one part each.
- A `<select>` reports its options at detection. A real value fills the option whose value or text matches it (ignoring case and accents, and treating "male"/"masculino" and "female"/"feminino" alike) and nothing if none matches. A synthetic value picks one of the options with the same per-site token, so a site always gets the same one. A dropdown never takes a joined value.
- Synthetic values for every field except national ID derive from the ADR-016 token.
- There is no migration: no vault written with the old fields is read.

## Consequences

- A rule written for `firstName` alone no longer answers a full-name field by itself: `lastName` needs the same rule.
- The submission history records a joined field under its first part.
- Backup, merge and the resolve-differences screen handle each of the seventeen fields as its own item, so two devices can differ on one without a conflict on the others.
- Matching a real country or state to a dropdown is by name or code only: "Brazil" does not match an option "Brasil".
