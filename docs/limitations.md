# Limitations

What this extension cannot do, and the risks that remain after its protections. The
design reasons are in [ADR-020](adr/ADR-020-autofill-visible-only-real-needs-click.md),
[ADR-021](adr/ADR-021-submission-history-labels-only.md) and the
[threat model](threat-model.md).

## It does not make you anonymous

The extension protects the identity data a form receives. It does not hide:

- your IP address,
- your browser or device fingerprint,
- your DNS lookups,
- your cookies, or tracking by third parties,
- your network traffic.

It is not a VPN, Tor or a tracker blocker. A site can still recognize you by those
means, and by anything you type yourself.

## A malicious site can read what is filled

The extension fills fields only if its visibility check says they are visible. The check
is a best effort, not proof that a person sees the field. Because it rejects on doubt, it
is cautious, but a hostile page can still get a value written into a field you cannot see.

Fields that are still filled:

- A field under an opaque overlay that has `pointer-events: none` or `inert`.
- A field painted over by a neighbour's `box-shadow` or `outline`.
- A field that `mix-blend-mode` blends into its background.
- A field whose text, border and background all have the page's colour.
- A small but real field (8x8 px) or a faint one (opacity 0.1).
- A field with a cover that leaves the five sampled points free.
- A field the page hides after it was checked, whether before it is written (by a
  listener that runs on an earlier field's write) or after.

Two known attacks:

- **Across two forms.** The checks run per form and forms are filled one after another. A
  listener on a write to the first form can reveal a hidden field in a second form just in
  time for its check, and hide it again afterwards.
- **On load.** A page can show a field for about 30 ms while it loads, long enough for it to
  pass the check and be filled, then hide it.

So a malicious site can capture what is filled without you seeing it. This risk is
accepted. What you can do:

- Keep **Fill real data automatically** off (the default). Then a real value is only
  written after you click, and the automatic fills are generated values.
- Prefer Generated, an identity or Nothing for sites you do not trust.
- Be aware that with the toggle on, real values can be captured this way without a click.
  Your real National ID is never filled this way.

## The buttons beside the fields

The buttons are drawn in a closed shadow root, act only on a real click and only after the
button, the choice and the field pass the visibility check
([ADR-029](adr/ADR-029-in-page-buttons.md)). What remains:

- **A page can tell the extension is installed.** It sees the element that holds the buttons,
  where they are, so which of its fields were recognised, and when you click one. It cannot
  read the menu, which never holds a value. It can remove, move or restyle the buttons, which
  only stops them from working.
- **No real data from the page.** The buttons offer Alias, Generated and ID (an identity's
  made-up values) only. Real data is written
  from the toolbar button's popup (or, if you turned on "Fill real data automatically", as the
  page loads). The popup lists only the forms found when the page loaded, so a form the page added
  later cannot get your real data from the extension; type it yourself.
- **You can be tricked into filling an alias or a generated value.** The extension checks the button
  once per animation frame and at the click, not what is actually painted, so a page written for
  it can cover a button or a choice with something else and uncover it as your pointer arrives, or
  lay a cover over it that lets the pointer through (`pointer-events: none` or `inert`). Your
  click then counts. It can write an alias, a generated value or an identity's values, never a real
  one. The first alias of a site is created on your connected addy.io or SimpleLogin account by
  that click.
- **A page that gets an identity's values learns them.** The names of your identities are drawn
  only in the closed shadow root, and ID is offered, with the same rows, whether or not you have
  any, so the page cannot read their list or count. What it receives is the values you chose to
  write, and two sites given the same identity can link it, as they could a real profile.
- **A button moved under your pointer.** A click on a button or a menu that moved, changed size,
  was covered or appeared in the last half second is ignored, so clicking right after scrolling
  does nothing. So is every click while the page keeps itself faded. A page that moves a button
  earlier than that can still place it where you are about to click.
- **Layout.** A button can cover a little of what is next to the field, sometimes the start of
  a neighbouring field, which the extension may then not fill. A field clipped by a scrolling
  box still shows its button outside the box. Inside a modal `<dialog>` or a popover the page
  shows in the browser's top layer, the buttons are covered and do nothing. They come last in
  the keyboard tab order.
- **The buttons do not look at custom fields.** Answer them in the popup. A field of yours that
  looks like a profile field still gets a button, which offers that profile field (a custom
  "Mother name" field may be offered a generated full name):
  check the name the menu shows. With "Fill real data automatically" on, a page may notice that
  a field a custom field claims was left empty.
- **While the vault is locked**, the menu only asks you to unlock from the toolbar button.
- **Nothing is not in the menu.** To send nothing, do not choose anything.
- **The generated National ID may be a real person's number.** It is a CPF with valid check digits
  ([ADR-032](adr/ADR-032-fake-national-id.md)), so it passes validation and may coincide with
  someone's real CPF. Use it only to test your own applications.
- **A Brazilian identity's phone number may belong to someone.** Brazil has no range of numbers
  reserved for fiction, so the mobile number of a Brazilian identity is only a valid-looking
  number with the area code of its town ([ADR-035](adr/ADR-035-identities.md)). Its CPF may
  coincide with someone's real one for the same reason as above.

## Saving a login and generating a password

- **A refused new login is saved too**, unless you press Discard within the 8 seconds the notice
  counts ([ADR-037](adr/ADR-037-save-notice-generator-passphrase-hint.md)).
- **Pressing Update, or Save in the popup, replaces the saved password.** The extension keeps no copy of the previous one
  and there is no undo.
- **A new password waiting to be saved is not replaced by a login sent while the vault is locked.**
  It cannot be told then whether that login is the saved one, so the login is not captured. This
  holds only for a password the extension recognised as new: its field has
  `autocomplete="new-password"`, or a name, id or label that says it is new, or it is the other
  password field of a form that marks which one is the current password, or it is one of the two
  password fields of a form where one is a confirmation, both sent filled in with the same value. A field whose name, id or label says it
  takes the current password never counts. When no field says it is new, a form with three password fields, one of them a
  confirmation, and none marked as the current one is not recognised, since it could be a change
  of password; nor is a form with a single password field, or with two and no confirmation, or with two sent with different values or one of them empty. A login
  sent while the vault is locked can replace what such a form left waiting. Only one login waits per site: with the vault unlocked, one with a password
  that is not saved replaces it.
- **A page can send its own form** from a script; what it sends is saved the same way.
- **The notice may not appear**: a tab closed or moved to a page where extensions do not run saves
  nothing, and two minutes after the submit no new notice appears: only the popup offers the login.
- **A notice already on screen has no time limit.** One waiting for an unlock stays, and can save
  the login once the vault is unlocked, however late.
- **The generator** is offered only on password fields inside a form. It does not know the site's
  password rules, and it may appear on a login field that does not say it asks for the current one. A field whose name or label
  reads like another secret (CVV, PIN, code, one-time code, token, security answer) gets none, a
  "passcode" included.
- **One-time codes and card codes are not saved.** A field marked `one-time-code` or as card data,
  or named like one (OTP, token, 2FA, MFA, CVV, CVC, card), is never taken as the password, so a
  password that lives in a field named that way is not offered for saving. A field that only says
  "code" or "PIN" is saved when it is the only password field on the form.
- **A password change that does not say which field is which** (no `autocomplete`, name, id or
  label telling the current or the new one) is captured with its first password.
- **The passphrase hint is not encrypted.** Anyone using this browser can read it.

## The button above a form

"Fill with FormMask" ([ADR-030](adr/ADR-030-fill-all-button.md)) has the protections of the
buttons beside the fields, with these differences:

- **One click, no menu.** A page that gets the button pressed without you meaning it receives
  the generated values, aliases and identity values your rules and default behaviour would have
  preselected. It never receives real data this way. Only when a field is answered with ID and no
  identity is known for the site does a menu ask which identity first.
- **A field set to Real stays empty.** The panel lists it for you to fill from the toolbar button,
  even if you have saved no value for it, so the page cannot tell which you have saved.
- **You do not see the answers first.** The panel under the button, the fields themselves and
  "What this site knows about you" show afterwards what happened.
- **A required field it leaves for you.** A field the extension does not recognise
  and any required field your rules or default behaviour answer with Nothing or Ask (all of them on a
  safe-mode site) are listed as "fill by hand". An optional field is blocked as it is everywhere.
- **Layout.** The button sits above the form's top left corner, or in its top right corner when
  the form starts at the top of the page, where it can cover a little of the form.

## Some legitimate fields are not filled

The visibility check rejects when in doubt, so you may have to type some fields yourself:

- A field only reachable by scrolling is not filled automatically. Pressing the fill button in
  the popup scrolls to it.
- A field only partly on screen, or partly covered at a sampled point (a floating label or
  a badge over the input, a sticky header).
- A field further to the side than the viewport.
- A field inside a container with a `filter` (as in some dark modes and transitions), a
  `mask-image` or a `-webkit-mask-box-image`.
- A custom control drawn over a transparent or tiny native input.

The browser tests for this run in Chrome. The Firefox build has its own tests in a real Firefox
(`pnpm test:firefox`), which CI also runs.

## What the record of submitted fields can still contain

The history of submitted fields records field labels and the kind of data, never values. It cleans each label,
but the cleaning is not a guarantee. A label may still carry:

- a proper name, address or other short text that the site writes into a label on a new
  page load, or that was never sent from this page;
- a number of 4 digits or fewer in the same situation;
- a value the page rewrites (abbreviated, translated, partly masked, or cut by the
  80-character limit) so that it no longer matches what you typed.

The page already has that data, but then it also sits in the history and in backups.

Other limits of this record:

- A listed checkbox was checked. An unchecked one is not listed.
- A form submitted without a browser `submit` event is not recorded. Some single-page
  apps submit this way.
- A submission made while the vault is locked waits in memory and is written on the next
  unlock. If the browser session ends before you unlock, it is lost.
- The cleaning also removes information. Some ordinary labels show `…` or `(label hidden)`.
- It covers every site where you send a form. On sites the extension never filled, only
  fields recognized as personal data are kept, so the vault does list those sites.
- The kind of data is a guess from the field's type, name, id, autocomplete hint and label. It can
  be wrong (`product_name` counts as a name) or missed. Values prefilled by the site or by a
  password manager count as typed.
- Turning it off does not delete what is already stored; the Dashboard's delete buttons do.

## Forms it does not see

The extension scans the page once, shortly after it loads, and only in the top-level
frame.

- **Single-page apps and dynamic forms.** A form that is added to the page after that scan,
  such as a signup form rendered by JavaScript, is not in the popup and is never filled
  automatically. The buttons beside its fields do appear, within about half a second, and
  fill it one field at a time.
- **Multi-step forms.** If every step is in the page from the start, the extension asks
  about the fields of later steps too, even though you have not seen them. A hidden step
  is skipped when filling, because its fields are not visible. A step that the page
  renders only after a click is not detected.
- **Forms inside frames.** A login form served from a third-party widget in an iframe is
  not seen, so it may not be fillable.
- **Fields outside a `<form>`.** Only fields inside a `<form>` element are looked at.
- **Submissions without a `submit` event.** A login captured on submit needs a real
  `submit` event. A page that sends the form from a button click without one is not
  captured.
- **Field recognition is a heuristic.** It looks at a field's type, `autocomplete`, name
  and id, then its visible label, using English and Portuguese words. A label can still be
  misread, or name a field in words it does not know. Fields it does not recognize are left
  alone; a required one is listed under "Fill by hand" in the popup. The "required or
  optional" guess is also a guess: a field counts as required by its `required` attribute,
  `aria-required` or an asterisk in its label, so a field marked only by colour, by an
  asterisk outside the label or by the page's own script counts as optional. It recognizes
  the seventeen fields of your profile (first and last name, birth date, national ID, gender, e-mail,
  phone, website, street, number, complement, city, state, postal code, country, company
  and job title), and the custom fields you add, matched when the words of a custom
  label appear in a field's label, name or id. A form's other fields are not managed.
- **Custom fields always ask.** They are never filled automatically, and no rule or
  setting changes that. They offer Real and Nothing only, are matched only once the vault is
  unlocked, and the "Who knows what" tab does not list them: the Privacy Ledger
  keeps their labels only.
- **The default behaviour only preselects.** "Default for every field" on the
  Personal data tab (Alias and generated, ID, Real, Ask or Nothing) sets what the popup starts on for a
  field no rule answers. It never fills by itself: you still press the fill button. It never
  preselects a real National ID, and does not apply to sites in Safe Mode, which start on
  Nothing, or blank when the form requires the field, nor to optional fields, whose built-in answer is Nothing. A
  required field never starts on Nothing: where the setting would give Nothing it starts on a
  generated value. A rule you set always wins, a Nothing rule included. When a backup is imported
  into an existing vault, this device keeps its own default.
- **Fill by hand lists what the popup knows.** It lists a required field that is not
  recognised or can only be answered with Nothing. A field the fill button leaves empty for
  another reason (hidden, a Nothing you chose, a dropdown with no option matching your
  value) is not listed.
- **One field holding several things.** A single full-name field gets first and last name
  joined, and a single address field gets the address parts joined. It is answered
  automatically only when every part would be answered the same way; otherwise it asks.
- **Dropdowns only take their own options.** For a country, state or gender dropdown, a
  real value fills the option that matches your value (by its value or its text, ignoring
  case and accents; "male" and "masculino" count as the same) and nothing when none
  matches. A synthetic value picks one of the options, the same one every time for a
  site. ID takes the option that matches the identity's value (a country also by its code
  or its name in English, Portuguese or the country's own language; a Brazilian state also
  by its name); when the list offers none, a generated option is filled and recorded as
  Generated, so it may not agree with the rest of the identity. Only the first 400 options of a dropdown are looked at.

## Safe Mode is incomplete

Automatic Safe Mode uses a fixed list of government and financial domains, kept inside the
extension. It does not look anything up, so many banks, governments and payment sites are
missing. Turn Safe Mode on by hand for those. It also only changes how the
profile fields are answered; it does not affect capturing or filling a saved login.

## E-mail aliases

- **Sites can link them.** With addy.io, aliases are created on your username subdomain
  (`x@you.anonaddy.me`), which is yours alone. Two sites that compare addresses can tell
  they belong to the same person. SimpleLogin uses the domain set in your account.
- **addy.io or SimpleLogin**, one at a time, with your own account. The addy.io free plan
  has one recipient and a monthly bandwidth limit; the SimpleLogin free plan stops at 10
  aliases. Past a service's limits, creating or forwarding fails.
- **addy.io can close your account.** Its [terms](https://addy.io/terms/) allow it if you
  repeatedly mark forwarded e-mails as spam (disable the alias instead) or keep several
  free accounts (use only one per person).
- **One alias per site address** (scheme, host and port): `www.example.com` and
  `example.com` get different ones.
- **Changes made on addy.io or SimpleLogin are not noticed.** An alias deleted or disabled there is still
  filled from the vault.
- **Another account or service.** After connecting a different account, or the other
  service (which disconnects the first), older aliases stay listed with their service and
  are still filled, but cannot be disabled from the extension until the original account,
  the one that made them, is connected again. Another account on the same service is not enough.
- **The permission prompt** may close the popup in some browsers. Open it again (the
  permission is remembered, but the choice goes back to the connected service, or to addy.io with
  none connected, so if you authorised SimpleLogin pick it again to enable the key field), or use **Open the
  Dashboard to connect**.
- A restored backup holds the key but not the permission: connect again.
- There is no button to delete an alias or to replace a disabled one.

## Passkeys

- **Firefox.** The extension's passkey unlock does not work in Firefox: the
  browser rejects the WebAuthn call from the extension's popup. The Firefox build has no
  passkey buttons; it is passphrase-only.
- **Authenticators.** Passkey unlock needs one that supports the WebAuthn PRF extension.
  The automated tests use Chromium's virtual authenticator, not a real Windows Hello. An
  older Windows or browser may not offer PRF for Windows Hello; the passphrase keeps working.
- **The passphrase is always a way in.** Adding a passkey does not make the vault harder to
  attack offline: the passphrase copy of the key is still on disk
  ([ADR-022](adr/ADR-022-wrapped-data-key.md)).
- **Older vaults and backups.** A vault from before ADR-022 or before the rename to FormMask
  does not open, and a backup file from before the rename is refused; see
  [Backup and recovery](backup-and-recovery.md#updating-from-an-earlier-version).
- **Passkeys for websites.** The extension does not create, store or use passkeys for
  the sites you visit. Its only passkey is the one that unlocks its own vault.

## What deleting does not do

- It is local. A site keeps what it already received, and your account there stays.
- Backup files made earlier still hold what was deleted, and restoring one brings it back.
- The dev log (cleared separately) and the list of sites that have an identity can still
  name a site whose records and login were deleted.
- Records are deleted per site or all at once, not one entry at a time. There is no button
  to delete a site identity.

## Not built yet

- **Biometric authorization.** Nothing asks for a fingerprint or face to release a value.
  The Privacy Ledger's authorization field is always empty.
- **More in-page interface.** Beside a field there is only the small button and its menu of
  Alias, Generated and ID (Generate password on a password field), above a form the button that
  fills it, and the save notice. One form is filled from
  one identity: a different identity per field is not offered yet. Saved logins, masked previews and auto-login are still in the popup
  only, or not built.
- **Site-specific rules.** The rule engine supports rules per site, but there is no screen to
  create them. You can set rules per field type, for all sites.
- **Revoking a site identity**, and sync between devices (use a backup file).

## What is stored in plain form

These weaknesses are stated in [Privacy](../PRIVACY.md) too:

- The popup shows saved passwords in plain text.
- A captured login waits, unencrypted, in the browser's session memory until it is saved (by you
  or by the notice) or discarded.
- The passphrase hint, if you write one, is in the browser's `storage.local`.
- The local dev log is not encrypted. It is off by default; if you turn it on, it holds
  site origins and field types, not your values.
- While the vault is unlocked, the key that opens it is in the browser's session memory.
  What the extension does and does not defend against on a compromised computer is in the
  [threat model](threat-model.md) and the [security model](security-model.md).
- With auto-lock set to Never, the vault stays unlocked until the operating system's screen
  locks or the browser closes.

## Importing passwords from a browser

- The extension cannot read a browser's password store. You export a file from the browser, and it
  holds every password in plain text. The extension cannot delete it: you delete it, and empty
  the recycle bin. Until then the file is as exposed as any file on your disk.
- Only passwords are imported. Addresses, payment and autofill data, passkeys and bookmarks are
  not in the file. The file of Chrome, Edge and Brave can hold the notes saved with your passwords
  (its `note` column), and they are **not** imported: copy the ones you need before you delete the
  file.
- Only the export of Chrome, Edge, Brave and Firefox is supported, read by its columns (`url`,
  `username`, `password`). A file from another tool is not tried and may be refused.
- Rows for apps, such as `android://` entries, and other addresses that are not `http:` or
  `https:` sites are skipped, as are rows with no password, an address that cannot be read or a
  damaged row. The preview lists each one with its row number in the table (the header is row 1,
  and a cell with line breaks does not add rows).
- A file over 5 MiB or with more than 10,000 rows is refused whole, and so is a file that is not
  UTF-8 text.
- A file within those limits can still not fit in the extension's storage. The preview does not
  check this: the import then fails, says so and saves nothing. In Chromium this happened with
  10,000 sites and passwords of 400 bytes, and with a second import of 5,000 sites where every
  password was different.
- A login the vault already has keeps its password. The file's other password waits under **Resolve
  differences**. If you settle it by keeping the vault's value and import the same file again, it is
  listed as different again: the import does not remember what you settled.
- A login you deleted comes back if the file still has it.
- **Undo last merge** puts the vault back as it was, and the copy it keeps holds the passwords of the
  vault before the import (see Importing a backup).

## Importing a backup

- There is no automatic sync. A vault learns about the other only when you import its file.
- Only the latest merge or resolution can be undone, and undoing restores the whole vault:
  anything changed since, on this device, is lost. The Dashboard says which action that is. Deleting data or disabling an alias discards
  the stored state, so after that there is nothing to undo. The stored state is a second encrypted copy of the
  vault, within the browser's `storage.local` quota.
- Accounts with different usernames on the same site are all kept. Where two vaults have the
  same username with different passwords, you keep one of the passwords when resolving.
  Changing a username is a new account: the old one stays until you delete it.
- A two-step login (a screen with the password alone) is saved with no username. A second account
  saved that way on the same site replaces the first if you press Update.
- A deleted login leaves a code of its username in the vault and in every backup file made
  afterwards, so that a later import does not bring the account back. The code cannot be
  reversed, but the key that made it travels with it: whoever can open the vault or the backup can
  check a guessed username (your e-mail address, for example) against it, and sees on which site
  an account was deleted. Backup files made before the deletion still hold the username and the
  password.
- When an import removes a login, the state kept for **Undo last merge** still holds it, username
  and password, until you undo, delete something or merge something else.
- A site that both vaults had sent generated values knows two sets. Only one is used from then on:
  this device's, until you choose.
- Deletions and changes are ordered by each device's clock. A wrong clock can make an older
  deletion or change win.
- A backup with a change dated more than 24 hours ahead of this device's clock is refused, for
  import and for restore. A device whose clock was ever that far ahead keeps those dates, so its
  backups are refused until real time catches up.
- Vaults last saved by a version without import support carry no change times: every difference
  is listed, and a deletion made before this version is not known.
- An alias created under another account or alias service than the connected one cannot be disabled from
  the Dashboard.
