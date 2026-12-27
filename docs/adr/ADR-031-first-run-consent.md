# ADR-031: A privacy statement the user accepts before a vault exists

## Status

Accepted.

## Context

The extension stores personal data, logins and records of what each site received, and its
content script reads forms on every page from installation. The Chrome Web Store user data policy
asks products to disclose how they handle user data and to get consent for it
(<https://developer.chrome.com/docs/webstore/program-policies/user-data-faq>). Principle 4 (explicit consent) and principle 6
(transparency) say the same from inside the project. Until now the first screen asked for a
passphrase and nothing else.

## Decision

1. **A screen before setup.** Until the user accepts, the popup shows, where the passphrase field
   would be, a plain-words statement: what is stored, that it stays on the device, what goes to
   `app.addy.io` and only if an addy.io account is connected, that the project receives nothing,
   and that it does not make the user anonymous. One button, **I understand and accept**, is the
   only way forward. The Dashboard shows the same screen in front of its own vault setup and its
   restore-from-backup form.
2. **Enforced in the background, not only drawn.** A new setting, `consentAccepted`
   (default `false`, in the plain settings of [ADR-018](ADR-018-settings-module-boundary.md)), is set by that button.
   `CREATE_ROOT_IDENTITY` and `RESTORE_VAULT_BACKUP` fail with `CONSENT_REQUIRED` while it is
   false, so no other page or message can create a vault around the screen.
3. **Once.** The choice is kept like any other setting. There is no way to take it back inside the
   extension: removing the extension removes it, and a new install asks again.
4. **Not a gate on the content script.** Form detection still starts at installation, as the
   privacy page says; it records nothing in the vault and sends nothing anywhere. The statement
   says so.
5. **Same words in `PRIVACY.md`.** `PRIVACY.md` carries the Limited Use statement the Chrome Web
   Store policy requires, and describes this screen.

## Consequences

- A user who declines can close the popup. The extension then does nothing useful, which is the
  point.
- Tests that create a vault must accept the statement first; the e2e fixture does it by default.
- The screen is a statement of what the code does, so a change to what is stored or sent has to
  change the screen and `PRIVACY.md` in the same commit.
