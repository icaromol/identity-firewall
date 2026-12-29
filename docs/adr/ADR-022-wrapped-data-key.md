# ADR-022: One random data key, wrapped by each unlock method

## Status
Accepted. Replaces the "one method derives the vault key" part of [ADR-012](ADR-012-vault-unlock-key-prf-and-passphrase.md); its two derivations (HKDF for the passkey PRF output, Argon2id for the passphrase) are kept unchanged.

## Context
Under ADR-012 the vault was encrypted with the key derived from the one method chosen at setup. A user could not have Windows Hello and a passphrase on the same vault, and losing the passkey meant losing the vault. Changing the method would have meant re-encrypting everything.

## Decision
- The vault has a **data key**: 32 CSPRNG bytes, generated at setup and at restore. It encrypts the index and the personal data with AES-256-GCM. Site payload keys still derive from `RootSecret` ([ADR-015](ADR-015-three-tier-vault-storage.md)).
- A **keyring** (`if_vault_keyring_v2` in `storage.local`) holds the data key encrypted once per method, each with AES-256-GCM and a fresh IV under the key that method derives:

  ```text
  passphrase:  Argon2id(passphrase, FixedAppSalt)  -> wraps the data key   (exactly one, mandatory)
  passkey:     HKDF-SHA256(prfOutput, FixedAppSalt) -> wraps the data key   (zero or more)
  ```

  Only Web Crypto and the Argon2id already in use ([ADR-003](ADR-003-web-crypto-not-custom.md)).
- The **passphrase is mandatory** (at least 12 characters) at setup and at restore. A passkey is added afterwards.
- Adding or removing a passkey needs the vault unlocked **and** the passphrase again, checked by the background. The passphrase slot has no removal path, and a keyring without it fails validation.
- The passphrase check made before the WebAuthn prompt (`VERIFY_PASSPHRASE`) never unlocks, so adding a passkey to a locked vault fails with `VAULT_LOCKED`.
- After setup and restore, the page keeps the typed passphrase in memory to offer the passkey. Any lock (this page, another one, auto-lock), seen as the key leaving `storage.session`, discards it and withdraws the offer; a lock while the WebAuthn prompt is open drops the registration.
- The popup offers the passkey first and always shows the passphrase form. Firefox is passphrase-only.
- While unlocked, the data key is cached in `storage.session`, as the derived key was before.
- **No migration.** A vault with an index and no keyring is reported as `VAULT_FORMAT_OUTDATED` and left untouched. When the key derivation labels moved to `formmask:*`, the keyring moved to `if_vault_keyring_v2`, so vaults made with the earlier labels are reported the same way, and the backup file went to `formatVersion: 2`, so a `formatVersion: 1` file is refused as incompatible on restore and import. There is no way across: the data opens only in the version that wrote it and has to be copied by hand.

## Consequences
- The vault is at most as strong as its passphrase: whoever can read the browser profile can attack that slot offline, passkey or not.
- Removing a passkey deletes its wrapped copy. It does not rotate the data key, so someone who already holds an old copy of the profile and that authenticator can still recover the data key. Rotating it would mean a restore into a fresh install.
- A removed credential stays on the authenticator until the user deletes it there; it no longer opens anything.
- A forgotten passphrase cannot be changed or reset. A registered passkey still unlocks the vault, but cannot add or remove methods.
