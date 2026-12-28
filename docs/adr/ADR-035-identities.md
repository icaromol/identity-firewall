# ADR-035: Identities, made-up data for a country, stored in the vault

## Status

Accepted. Covers the generator, the storage and the Dashboard's Identities tab. How an identity is offered and filled comes with the screens that use it.

## Context

The Fake answer ([ADR-016](ADR-016-deterministic-synthetic-values.md)) gives each site its own values, derived from the root secret. That is right for isolation, but the values do not hang together: the name, the town and the postcode of one site are unrelated, and the user cannot see or reuse them. The owner decided (issue #28) to add "Identities": sets of made-up data for a chosen country, with fixed values, as many as the user wants, one of them marked as the default or "Always ask". An identity is a separate answer next to Real and Fake, not a replacement for Fake. The Aliasfill extension (MIT) already has credible country data and a generator for it.

## Decision

- **Name.** In code an identity is a `persona`, so it is not mistaken for the root identity or a site identity. The interface says "Identity".
- **Generator.** `shared/persona/` holds a country sheet format and a generator, adapted from Aliasfill and rewritten in TypeScript. A sheet lists common first and last names, company suffixes, street names, real towns with their region and postcodes, the highest house number and a phone generator. The sheets so far are Germany, the United States, the United Kingdom, France and Brazil. Each phone number, except Brazil's, comes from a range reserved for fiction: Bundesnetzagentur drama numbers, NANPA 555-0100 to 555-0199 (with the area code of the town), Ofcom 07700 900000 to 900999 and ARCEP 06 39 98 00 00 to 99 99. Brazil has no such range, so its mobile number (national format, with the area code of the town) may belong to someone, the sheet is marked `reserved: false` and the interface has to say so. A Brazilian address is one real CEP with its street, neighbourhood, town and state taken together from a list of real postcodes, and the identity also holds a CPF made by the same code as the Fake National ID ([ADR-032](ADR-032-fake-national-id.md)). The values are first and last name, birth date (18 to 75 years old), e-mail, phone, street, house number, town, region, postcode, country and company. Bank and card data are not taken over.
- **Randomness.** `crypto.getRandomValues` only, with rejection sampling so that every choice is equally likely, as in the password generator.
- **Nothing real by accident.** The e-mail is on `example.com`, reserved for examples, unless an alias is used. A phone comes only from a range reserved for fiction, and the sheet names the source of that range. Each address is a real town with its own postcode but never tied to the name.
- **Storage.** `PersonalData.personas` holds `{ id, name, country, values, createdAt }`, encrypted in the personal data tier with the custom fields ([ADR-015](ADR-015-three-tier-vault-storage.md)). `defaultPersonaId` names the default; without it the user is always asked. The values are generated once and change only when the user regenerates them. `SET_PERSONAL_DATA` cannot write either key.
- **Changes.** Create, rename, regenerate and delete, each from an extension page only, each stamped like a custom field ([ADR-024](ADR-024-backup-import-merge.md)): the random `id` never changes, a rename or a regeneration is a new version, a deletion stays recorded.
- **Dashboard.** The Identities tab lists them, creates one by name and country, renames, shows every value under its label, generates the values again and deletes after a confirmation. A Brazilian identity says beside its phone number that the number is not reserved. A select chooses the default identity or "Always ask". Regenerating asks for no confirmation: it changes only made-up values.
- **Backup, merge, delete all.** Identities go into the backup file with the rest of the tier. An import joins the identities of both vaults by `id`; one changed on both sides is a difference to resolve, and one deleted on either side stays deleted. Each device keeps its own default, as with the default behaviour, and loses it if that identity is gone. "Delete all records" also deletes every identity, so an older backup does not bring them back.
- **No migration.** There are no users yet.

## Consequences

- A site that gets an identity gets values that look like one person in one town, which Fake does not give.
- Two sites given the same identity can link it, as they could a real profile. That is the user's choice; each site can still get Fake.
- The values are made up, so the buttons on the page may write them. They never write real data, and identity values are never written to the logs or the history of sent forms.
- A name a user picks for an identity appears in the description of an import, as a custom field's label does.
