# User guide

This guide covers everyday use of the extension. To install it, see the
[README](../README.md). For what it cannot do, read [Limitations](limitations.md).

The extension has two screens:

- The **popup**, opened from the toolbar icon. It is about the site in the current tab.
- The **Dashboard**, opened with the gear icon in the popup. Its tabs are *Who knows what*, *Personal data*, *Identities*, *Backup* and *Settings*, plus *Resolve differences*
  while something differs after an import. **Lock** in the top corner locks the vault.

## 1. Create the vault

Open the popup. The first time, press **Read and accept**: the Dashboard opens with a short
privacy statement in plain words (what the extension stores, that it stays on your device, and
what goes to an alias service if you connect an account). Press **I have read and accept**;
there is no vault, and no restore from a backup, until you do. It is asked once. Open the popup
again, type a **passphrase** of **at least 12 characters**, type it again, and press
**Set up with Passphrase**. It is mandatory. A meter estimates how hard it is to guess. You may
also write a **hint**, shown on request while the vault is locked. **The hint is not encrypted**:
anyone using this browser can read it. A hint that contains the passphrase is refused.

Right after that, the popup offers **Turn on Windows Hello / passkey**. The browser asks you
to create a passkey (Windows Hello, Touch ID or a security key) that opens the same vault.
It needs an authenticator that supports the WebAuthn PRF extension; if yours does not, you
get an error and keep using the passphrase. You can skip it with **Not now** and add it
later. If the vault locks before you finish, the offer goes away; add the passkey later. Passkeys are not available in the Firefox build.

There is no password reset and no server that can recover the vault for you. If you lose
the passphrase and have no passkey, the vault cannot be opened. Make a backup
(see [Backup and recovery](backup-and-recovery.md)) before you rely on it.

Once the vault is unlocked, the Vault card disappears and the lock icon in the popup
header takes over: click it to lock, or, with a passkey, to unlock. While the vault is
locked the popup shows nothing but the Vault card: the passkey button first, when you have
one, and the passphrase field below it.

### Add or remove a passkey

Dashboard, **Settings** tab, **Unlock methods** card, with the vault unlocked. Type your
passphrase again, then press **Add Windows Hello / passkey**, or **Remove** next to a
passkey. The passphrase itself cannot be removed.

A removed passkey no longer opens the vault. It stays listed in Windows or your password
manager until you delete it there.

## 2. Fill in your personal data

Dashboard, **Personal data** tab. Enter the values the extension may send when you choose
"real", then press **Save changes**. The fields are: first name, last name,
birth date, national ID, gender, e-mail, phone, website, street, number, complement, city,
state, postal code, country, company and job title.
You do not have to fill all of them. A field you leave empty cannot be sent as "real".

Under the profile, **Custom fields** holds values of your own for forms the profile does not
cover, such as a passport number. Type a label and a value and press **Add**; edit a row and
press **Save**, or **Delete** it. A form field whose label, name or id contains the words of
your label is offered that value: "Passport number" is offered to a field named
`passport_number`, and "Mother's name" to `mother_name` (instead of your own name). A custom
field is always sensitive. It is never filled automatically, whatever your rules say and even
if "Fill real data automatically" is on; the popup starts it on Nothing (blank when the form
requires it) and only offers Real and Nothing. Filling with Real writes it. It is stored encrypted, is part of the backup
and is merged like the rest of the profile.

### Identities

Dashboard, **Identities** tab. An identity is a set of made-up data for one country: a name,
birth date, e-mail, phone, address, company and, for Brazil, a CPF. Type a name for it, pick
the country (Germany, United States, United Kingdom, France or Brazil) and press **Create
identity**. Every value is listed under its label. The values are made once and stay the same
until you press **Generate again**, which replaces all of them. **Rename** changes only the
name. **Delete** asks first; a site that already received the values keeps them.

**Default identity** is the one a field answered with ID gets when no rule names another and the
site got none yet. With **Always ask** there is no default: a rule's identity comes first, then
the one the site already got, and you are asked only when there is neither. If you delete the default, the setting goes back to Always ask. The e-mail of an identity is on `example.com`, so it
reaches nobody. Phone numbers come from ranges reserved for fiction, except in Brazil, which
has none: a Brazilian identity has a **?** beside its phone number (point at it or focus it) that
says so, because that number may belong to someone. Identities are stored encrypted, are part of the backup and are merged like the
rest of the profile. To fill a form from one, answer its fields with **ID** (section 3).

## 3. Answer per field

On a page with a form, the popup shows the site, how many fields it found and one row per field the
extension recognized. It recognizes the fields of your profile, from the field's type,
`autocomplete`, name and id, and otherwise from its visible label, in English and
Portuguese. Other fields on the form are left alone. Each row has an icon for the kind of data and the page's label. Under it, when
they apply: the type in plain words ("First name", "E-mail", left out when the label already
says it) and "optional" if the form does not seem to require it. The same words are
used for the answers everywhere in the popup and the Dashboard: Real, Alias, Generated, ID, Nothing and Ask. A field counts
as required when it has the `required` attribute, `aria-required` or an asterisk in its
label.

**Fill by hand** lists, by their label, the required fields the extension has nothing to
fill with: ones it does not recognize (an "Annual volume" dropdown, a terms checkbox) and
ones that can only be denied (a custom field on a dropdown that does not offer your value).
Type or pick those yourself.

Some fields hold more than one thing. A single full-name field receives your first and
last name joined with a space, and a single address field receives the address parts
joined with commas; a field named `given-name` gets only the first name and
`family-name` only the last. Such a field is answered automatically only when every part
it holds has the same rule, and asks otherwise.

For a dropdown (country, state, gender), "Real" fills the option that matches your saved
value and nothing if the site offers no such option. "Generated" picks one of the
dropdown's own options, the same one every time for that site. "ID" fills the option that
matches the identity's value: a country also by its code or its name in English, Portuguese
or the country's own language, a Brazilian state also by its name. If the site offers no such
option, a Generated one is picked from the list and recorded as Generated.

For each field you pick one answer:

| Answer | What the site receives |
|---|---|
| Real | The value from your Personal data tab. Only offered if you saved one. |
| Generated | A made-up value derived from your vault and the site. It is the same every time for that site and different between sites. |
| ID | The value of one of your identities (section 2). A value the identity does not have, such as a website, is Generated instead. |
| Nothing | Sends nothing. The field is left empty. |
| Alias (e-mail only) | An address from your addy.io or SimpleLogin account that forwards to you. One per site. |

**ID.** A form is filled from one identity. When a field is answered with ID, the popup shows
an **Identity** selector under the form's fields, set to the identity this site already got,
or else to your default identity. With Always ask and a site that got none yet, it starts on
"Choose…" and you pick one. It also stays on "Choose…" when rules name different identities for
the form's fields. The choice applies to every field of the form answered with ID.
The site keeps the identity it was given: next time it is preselected again. "What this site
knows about you" and the Dashboard name the identity, for example `ID "Shopping"`. A field
answered with ID is never filled when the page loads; it waits for the fill button.

For National ID, Generated is test data: a CPF (`000.123.456-XX`) with valid check digits, so it
passes validation. A valid number may coincide with a real person's CPF; use it only to test
your own applications.

**E-mail aliases.** Choosing Alias before you have connected shows a box in the popup.
Pick addy.io or SimpleLogin, create a free account and an API key there (the box links to
both pages), press **Authorise access to** that service's host and allow it, then paste
the key. The key field stays disabled until access is allowed; if you refuse, the box says
why and you can press the button again. The popup also offers **Open the Dashboard to
connect**. You can connect in the Dashboard under Settings too. Only one service is
connected at a time: picking the other one says that connecting it disconnects the first.
Aliases already made stay listed with their service and keep filling their sites; to
disable one, connect its service again. The alias is created when you press the fill
button, never just by opening a page. A saved, active alias is reused on later visits
without calling the service. If a call fails (unreachable, key refused or limit hit), the
e-mail field is not filled, the other fields you approved still are, and the popup says
why. The real e-mail is never used instead. The Dashboard lists which site has which alias
and can disable one. With addy.io, new addresses end in your username subdomain, so sites
can link them to each other. Don't mark forwarded e-mails as spam (disable the alias
instead). addy.io's [terms](https://addy.io/terms/) let it close accounts that do, or that
keep several free accounts, so keep only one per person.

The popup pre-selects what your rules say. For a field that no rule answers, it
pre-selects your **Default for every field** (top of the Dashboard's Personal data tab, used
for fields without a rule):
**Alias and generated** (the default: an alias for e-mail, a Generated value for everything
else), **ID** (an identity's values), **Real**, **Ask** (the picker is left blank) or **Nothing**. This only pre-selects:
nothing is filled until you press the fill button, and a Real value still needs that press.
Your own rules always win. A real National ID is never pre-selected, and sites in safe mode are
never pre-selected with a value: a required field there starts blank, so you choose, and an
optional one starts on Nothing, as do other optional fields. A required field never starts on Nothing without a rule
of yours: if your default is Nothing, or the Real answer is not offered, it starts on the
alias or the Generated value instead. An optional field whose Real answer is not offered
starts on Nothing. The setting is kept in your vault, so a backup carries it.
Under **More options**, **Deny optional fields** sets every optional field to Nothing in one
click. The Safe mode switch and the password generator are there too.

Press the fill button to fill. It says how many fields it will write ("Fill 3 fields", or
"Fill nothing" when every answer is Nothing); hidden fields are skipped. After you press it, the popup confirms
with a short message, and what the site received is recorded (see section 9). If you approved
at least one field and none could be written (fields hidden or covered, or the page changed),
the popup says that nothing was filled instead: reload the page and try again.

### Fields shown before and after filling

- **Before:** one row per field with the answer chosen, and the number of fields on the button. For a saved login, "Fill will fill" lists the fields it would write. Fields the
  extension would skip are not listed.
- **After, when it filled by itself:** a "Filled automatically" list with each field and
  its answer.
- **After, in every case:** the list "What this site knows about you" (closed until you click
  its title) and the Dashboard's *Who knows what* tab, which show what each site received or
  was denied (section 9).

The extension skips a field that is not visible and records only what it really wrote.

### The button beside a field

Once your vault exists, a small shield button appears to the right of each field the
extension recognizes (when there is no room there, above the field's right end, or below it at the
top of the window). It also appears
on forms the page adds after it loaded, which the popup does not list. Click it, then pick
**Alias**, **Generated** or **ID** in the menu that opens. Alias is listed only for
e-mail, once addy.io or SimpleLogin is connected or the site already has an alias. ID shows
the name of the identity it will use (the one this site got, or your default); without one,
the menu shows one identity at a time: click it to fill, or **Another identity** for the
next. ID is listed even before you create an identity, then says "No identity yet".
**Real is not offered in the page**: to send real data, open the popup from the toolbar button.
The buttons do not look at your custom fields: a field that is one of yours but looks like a
profile field (a custom "Mother name" looks like a full name) may get a button that offers a generated
profile value. Answer your custom fields in the popup. Above the choices the menu names the data
that would be filled (for example **First name**), whatever the page calls the field: check it.
The buttons and menus look the same whatever you have saved. To send nothing, close the menu
(click elsewhere or press Escape).

Only the field you chose is filled, with that one value, and it is recorded in "What this
site knows about you" like a fill from the popup. Your rules and default behaviour do
not change what the menu offers: the click is your choice. While the vault is locked, the
menu asks you to unlock it from the toolbar button.

The button ignores a click made within half a second of it appearing, moving or being covered
(after a scroll, say), and fills nothing if the field is hidden or covered at that moment, or if
it now asks for other data than the menu named; the menu then says so. A page cannot click it or
read the menu, but it can see that the button is there, and a page written for it can get you to
click it without seeing it; that never writes real data. See
[Limitations](limitations.md#the-buttons-beside-the-fields).

### Generate a password in the page

A password field in a form also has the button, unless it asks for your current password. Its menu
has **Generate password**: 20 random characters (fewer when the field allows less), written into
that field and into a visible confirmation field. The extension does not know the site's password
rules; if it refuses the password, change it by hand.

### The button above a form

Above each form with recognized fields (in its top right corner when the form starts at the top
of the page) there is a **Fill with FormMask** button. One click fills every recognized
field with what the popup would have preselected for it: your rule for that field if there is
one, otherwise your default behaviour (section 4). That means a field set to Ask or Nothing is
left empty, an optional field stays blocked, and on a site in
safe mode nothing is filled. **A Real value is never written by this button**: a field your rule
or default behaviour sets to Real stays empty, whether or not you saved a value, and is listed for
you to fill from the toolbar button. If a field is answered with ID and neither the site nor
your default names an identity, a menu **Which identity?** opens first, one identity at a time
as beside a field, and the form is filled from the one you click. The popup lists only the
forms found when the page loaded.

A panel under the button then says what was **filled**, what **failed** (the field was hidden
or covered, the page changed, or the alias could not be obtained, with the reason), which fields
were **left empty because they are real data**, and which **required fields you must fill by
hand**. A field that is disabled, or already ticked, chosen or typed into, is in neither of the
last two lists. It lists field labels only, never values. Each fill is recorded in "What this site knows
about you". The same protections as the button beside a field apply, except that there is no
menu. While the vault is
locked, the button asks you to unlock it. See
[Limitations](limitations.md#the-button-above-a-form).

## 4. Rules (automatic answers)

Dashboard, **Personal data** tab. The dropdown next to each field sets the answer used
for every site: **Default**, Real, Generated, ID, Nothing or **Ask**. The built-in
defaults are:

| Field | Default |
|---|---|
| E-mail | Alias if an alias service is connected and the field is required; Ask without a connection |
| Every other field, National ID included | Ask |

How an answer is chosen for a field, in order:

1. **Safe Mode** for the site: always Ask (section 5).
2. A rule for that specific site. The engine supports these, but there is no screen to
   create one yet.
3. Your rule for the field type (the dropdown above).
4. If the field looks optional: Nothing.
5. The built-in default above.

National ID never resolves automatically to a real value: with a Real rule it still asks. A
Generated, ID or Nothing rule applies to it like to any other field.

If every recognized field on a form has an answer other than Ask, the form is handled
without the popup. If even one field still needs an answer, nothing is filled
automatically and the popup asks. The toolbar badge shows how many fields are waiting
for you, plus one for a captured login you have not saved yet.

## 5. Safe Mode

Safe Mode makes the extension ask about every field and ignore your saved rules for the
site. It is meant for sites where a mistake is costly.

- **Manual:** in the popup, use the **Safe mode for this site** switch under **More options**. The popup
  warns that automatic identity autofill is disabled.
- **Automatic:** the extension turns Safe Mode on by itself for addresses that look like
  government or financial sites, using a fixed list built into the extension (no network
  lookup). It covers the `.gov`, `.mil` and `.jus` domains, government branches under a
  country domain (such as `gov.br`, `gov.uk`, `gob.mx` and `gouv.fr`), the `.bank` and
  `.b.br` domains, and a short list of well-known financial companies. The popup says
  "Safe mode is on automatically" and the switch cannot be turned off. The list is kept in
  [`shared/autoSafeMode.ts`](../shared/autoSafeMode.ts).

The list is not complete, so a bank or government site that is not on it is not
protected automatically. Turn Safe Mode on by hand for those. Safe Mode only changes how
the profile fields are answered. It does not stop a login from being captured
or filled when you ask.

## 6. Your real data needs a click

By default, a "real" value is never written on its own. When a rule says Real, that
value waits, and it is filled only after you press the fill button in the popup. No button in the
page writes it. Generated values
can be filled on page load without a click, once every recognized field
on the form has an answer. Identity values never are: an ID answer waits for a click.

The extension also skips any field it cannot confirm is visible: hidden, covered, tiny or
off screen. A field that needs scrolling is not filled automatically, but pressing the fill button scrolls to it.

### The opt-in toggle, and its risk

Dashboard, **Settings** tab, **Fill real data automatically**. It is off by default.
When on, fields whose rule is Real are filled when the page loads, without a click.
Your real National ID is never filled this way.

The risk: a malicious page can contain a field that is invisible to you but looks
visible to the extension's check, and read what is written into it. With this toggle on,
that includes your real data, and you would not see it. See
[Limitations](limitations.md). Leave it off unless you trust the sites you visit.

## 7. Logins

The extension keeps one password per username on each site, so a site can hold several
accounts. Saving a different username adds an account; saving the same username again
replaces its password. A site has at most one passkey.

- **Capture:** when you submit a form that has a password field and the extension
  recognizes the login, nothing is saved yet. A notice in the top right corner of the page offers
  **Save** and **Discard**, and a new login **saves by itself after 8 seconds** on screen. When
  that username is already saved with another password, the button is **Update** and the saved
  password **changes only if you press it** (or Save in the toolbar popup). The notice follows you to the next page. Press
  Discard if the site refused the login: it also removes that submit from the record of submitted fields and disables the
  e-mail alias made for that sign-up. The popup offers the same Save and Discard. With the vault
  locked nothing is saved: unlock it from the toolbar button and the notice offers **Save** again.
  The captured password is held in the browser's session storage until then. On a form that changes
  a password, the new one is captured. If the vault locked after you sent the login, Discard says it
  has not finished: unlock and press it again.
- **Generate password:** the popup's **More options**, **Password generator**, creates a random
  20-character password. You can copy it, or enter a site (prefilled with the current
  one) and a username and press **Save credential**.
- **Saved logins:** the popup shows a login saved for the current site: the username and
  the password in plain text, and a **Fill** button. When the site has several accounts, a
  drop-down above it picks which one is shown and filled. Fill writes into the login form
  it detected and lists the fields it would write first.

A saved login is only filled when you press Fill. There is no automatic login fill yet.

### Import passwords from a browser

An extension cannot read the passwords a browser has saved. To bring them in, you export them
from the browser to a file, and the extension reads that file. The file holds **every
password in plain text**, so delete it when you are done.

1. Export the file in the browser:
   - **Chrome, Edge and Brave:** open the browser's password manager, then Settings, then
     **Export passwords**.
   - **Firefox:** open `about:logins`, open the menu, then **Export passwords**.
2. Open the Dashboard, the **Backup** tab, with the vault unlocked. Under **Import passwords
   from a browser**, choose the file.
3. Read the preview. Nothing is saved yet. It counts the logins that are new, different,
   already saved and skipped. It lists the new and different ones, and each skipped row with its
   row number and the reason; the ones already saved are only counted.
4. Press **Import**, or **Cancel** to change nothing. When the file would change nothing, the
   only button is **Close**.
5. Notes saved with your passwords are **not imported**: copy the ones you need first. Then
   **delete the file**, and empty the recycle bin. The extension cannot do it for you, and until
   you do, anyone who can open that folder can read every password in it.

A login the vault already has keeps its password. If the file has another password for it, the
login is listed as **different** and waits under **Resolve differences** until you pick one. The
import is one step: **Undo last merge**, in the same tab, puts the vault back as it was before
it. Only passwords are imported; see [Limitations](limitations.md) for what is left out.

## 8. Auto-lock

Dashboard, **Settings** tab, **Auto-lock after**: 30 seconds, 1 minute, 5 minutes,
15 minutes, 30 minutes, 1 hour or Never. The default is **30 seconds**.

It uses the browser's idle detection for the whole computer, not only activity in the
extension. The vault also locks right away when the operating system's screen locks, even
if you chose Never. While it is locked, the popup asks you to unlock before it shows
anything about the current site. The key that unlocks the vault is kept in the browser's
session storage, which the browser clears when it closes.

## 9. What each site knows, and the record of submitted fields

- **What this site knows about you** in the popup lists which fields were sent and with
  which answer (Real, Alias, Generated, or ID with the identity's name), which were denied, and the time of the last
  access. It holds field names and answers, not the values. It starts closed: click the
  title to open it.
- **Who knows what** in the Dashboard answers "which sites have my data, and which
  data". One card per site, with the day it last
  got something and each kind of data listed once under Real, Alias, each identity it got
  (`ID "Shopping"`), Generated or Nothing.
  **Details** on a card shows the answers given (for the e-mail, the latest one only), whether the data was typed or filled, the first
  and last date, the site's saved logins and alias, and the delete buttons. The search matches a
  site address or a kind of data. **Filters and totals** shows how many sites have your real
  data, have generated data, or got nothing (one site can count in more than one), filters by data
  type and by that kind, and switches to **By data type**, which shows, for example, every site
  that has your phone.
  - **Real** means the extension filled your real value or a saved login, or you typed into
    a field of that kind and sent it. What you typed is not compared with your stored data.
  - Once a site got real data it stays in Real, even if you deny it later.
  - **Unknown** is history recorded before the kind of data was kept.
- **Forms sent to this site** in the popup, also closed until you click its title, shows, for
  each form you submitted, the time
  and the name of each field with the word "extension" or "typed", telling you whether
  the extension filled it or you did. It only holds the **label** of each field, **never
  its value** (see [ADR-021](adr/ADR-021-submission-history-labels-only.md)).

Details of the record of submitted fields:

- It is kept for every site where you send a form, typed by hand included. On a site the
  extension has never filled, only fields recognized as personal data are kept.
- The kind of data is guessed from the field's markup, so it can be wrong or missed. A value
  the site prefilled, or that a password manager filled, counts as typed.
- It keeps up to 500 entries per site, encrypted in the vault, and it is part of
  backups. Past that the oldest are removed, but the most recent evidence of each kind of
  data, typed or filled by the extension, is kept.
- E-mail addresses, numbers of 5 or more digits and masked numbers are replaced with `…`
  in labels. A label that repeats something you typed in the same form shows
  `(label hidden)`. So an ordinary label may look blank at times.
- A ticked checkbox appears in the list, so a listed checkbox was checked.
- Forms that never fire a browser `submit` event are not recorded.
- It can be turned off: Settings, **Record which fields are sent**. This stops new
  entries. It does not delete the ones already stored.

The filters are not a guarantee. See [Limitations](limitations.md) for what can still end
up in a label.

### Delete records and saved logins

Dashboard, *Who knows what* tab, under a card's **Details**, with the vault unlocked. Every button asks you to
confirm first.

- **Delete records**, on a site: removes that site's Privacy Ledger entries and the forms
  recorded as sent to it.
- **Delete all records**: the same for every site. It also clears the list of sites that got
  generated values, which deleting one site's records keeps, and deletes your identities. Importing an
  older backup later does not bring that list or those identities back.
- **Delete login**, under **Saved logins** in the card: removes that one saved login. A site with
  several accounts has one row, and one button, for each. The username and password are removed.
  A code of the username that cannot be reversed stays in the vault and goes into your backup
  files, so that importing an older backup does not bring the account back (see
  [Limitations](limitations.md)).

Deleting records keeps your firewall rules, Safe Mode choices and saved logins. Deleting a
login keeps the records. All of it is local: **the site keeps whatever it already
received**, and your account there is not touched. It cannot be undone, except by restoring
a backup made earlier. Deleting also discards the copy kept for **Undo last merge**, so that
undoing never brings back what you deleted. Disabling an alias discards it too.

After a site's records are deleted, the history no longer counts that site as filled, so
new submissions there record only fields recognized as personal data, until the extension
fills it again. The list of fields filled in the current browser session, shown in the
popup, is not cleared. A new login you submit can be saved again.

## 10. Other settings

- **Local dev log** (Settings): Off, Info or Debug. Default is Off, so nothing is
  recorded until you choose Info or Debug. It is for
  troubleshooting, stays on your device, and can be viewed, cleared and downloaded in the
  Settings tab. Downloading asks for your passphrase or passkey again. See
  [Privacy](../PRIVACY.md).
- **Backup**: see [Backup and recovery](backup-and-recovery.md). **Undo last
  merge** puts the vault back as it was before the latest import or resolution; whatever you
  changed since is lost. The line above the button says which action will be undone.
