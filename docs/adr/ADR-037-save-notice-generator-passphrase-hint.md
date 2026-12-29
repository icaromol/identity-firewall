# ADR-037: A save notice on the page, a password generator beside password fields, and a passphrase hint

## Status

Accepted. Extends [ADR-029](ADR-029-in-page-buttons.md).

## Context

The owner's test in Firefox found that a login was stored (with saving automatic) or offered only
in the toolbar popup as soon as the form was sent, before the site had accepted it; that there was
no way to generate a password where it is typed; and that a passphrase could be mistyped once and
lock its owner out.

## Decision

1. **Nothing is saved on submit.** The captured login stays in session memory. A notice in the top
   right corner of the tab that sent it offers **Save** (or **Update**, when that username is
   already saved) and **Discard**. A new login saves by itself after 8 seconds on screen; an
   Update never does, and needs the press: a code or card field taken for a password would
   otherwise replace the good one with no undo. It is shown on
   the page that follows the submit, or on the same page when it does not navigate. It first
   appears within two minutes of the submit; past that only the popup has the login. A notice
   already on screen has no time limit: one waiting on a locked vault can still save after the
   unlock. The "Auto-save without asking" setting is removed.
2. **The notice is drawn like the field buttons**: closed shadow root, a click counts only when
   real (`isTrusted`) and on a button that has stayed where it was put. It is told the site's host
   and what would happen, never a username or a password, and background answers it only for the
   capture made in its own tab, from the top frame. The countdown stops while the tab is hidden or
   the buttons are covered or moved. With the vault locked nothing is saved: the notice asks again
   until the vault is unlocked, then offers Save or Update, and closes once the popup has answered.
   When a submit carries the current password and a new one (told by `autocomplete`, name, id or
   label), the new one is what is captured. A name, id or label that says "current" wins over
   `autocomplete="new-password"`.
3. **Discard takes back that submit**: the captured login, its entry in the record of submitted
   fields, and, for a new account, the e-mail alias the extension made for it in the last ten
   minutes, which is disabled at the alias service. Saving the account ends that right over the
   alias. If the vault locked after the submit, Discard says it did not finish and keeps the
   capture, which then no longer saves by itself, to be discarded again once unlocked. A login sent
   with the vault already locked can be discarded at once.
4. **Generate password.** A password field inside a form, unless it asks for the current password
   or another secret (a card's CVV or CVC, a PIN, a code, a security answer), gets a button whose menu generates 20 random characters (fewer when the field allows less) and
   writes them into that field and its visible confirmation. Hidden, disabled and read-only fields
   are left alone. The password is made in the content script, after the user's click.
5. **Choosing the passphrase.** It is typed twice and scored with
   [zxcvbn-ts](https://github.com/zxcvbn-ts/zxcvbn) (MIT), loaded only then. The score does not
   block: the only requirement is still the minimum length.
6. **Hint.** Optional, up to 100 characters, stored **unencrypted** in `storage.local` because it
   is read while the vault is locked. A hint that contains the passphrase is refused. It is not
   part of backups, and a restore removes it.

## Consequences

Residual risks, accepted:

- A new login the site refused is saved too, unless the user presses Discard within the 8 seconds.
- A page can send its own form from a script, and what it sends is saved the same way.
- A tab closed, or moved to a page where extensions do not run, before the countdown ends saves
  nothing; the popup still offers the login until the browser closes.
- A site's password rules may refuse the generated password.
- Anyone using the browser profile can read the hint.
