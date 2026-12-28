# Chrome Web Store listing (draft)

Draft only. Nothing here is published. Open items are in [pending.md](pending.md).

Requirements were read on 2026-12-26 from the pages linked in each section. Check them again before submitting.

## Store listing tab

Fields and image sizes: <https://developer.chrome.com/docs/webstore/cws-dashboard-listing>, <https://developer.chrome.com/docs/webstore/images>. Listing rules: <https://developer.chrome.com/docs/webstore/program-policies/listing-requirements>.

### Name

Identity Firewall

Taken from the manifest `name`, 75 characters at most (<https://developer.chrome.com/docs/extensions/reference/manifest/name>).

### Summary

Decide what each website gets to know about you: real, fake or nothing, field by field. Local encrypted vault.

110 of 132 characters. Taken from the manifest `description` (<https://developer.chrome.com/docs/extensions/reference/manifest/description>).

### Description

Identity Firewall lets you decide what each website gets to know about you. When a page has a form, you answer per field: send your real value, send a fake one that stays the same for that site, or send nothing.

Features

- Encrypted vault kept in your browser, unlocked with a passphrase of at least 12 characters or, once you turn it on, with a passkey. It locks itself after inactivity (30 seconds by default).
- Recognizes the fields of a full profile in forms: first and last name, birth date, national ID, gender, e-mail, phone, website, address, company and job title.
- Your real data is written into a page only after you click, unless you turn on the opt-in setting.
- Once you have created a vault, a small button beside each field it recognizes and a "Fill with ID Firewall" button above the form. They only write an alias or a fake value, never your real data.
- For testing, a National ID can be faked (a CPF with valid check digits, which may match a real person's: use it only in your own apps). Your real one is never filled automatically.
- Rules: set a default answer per kind of data.
- Safe Mode asks about every field on a built-in list of government and financial domains (the list is not complete), and on any site you choose.
- Saves and fills logins per site, and generates random passwords.
- Keeps a record of what each site received and which form fields you submitted. It records field labels, not the values you typed.
- Optional e-mail aliases, one per site, through your own addy.io or SimpleLogin account.
- Encrypted backup file that restores into an empty vault, or merges into an existing one after a preview.

What data it handles

- The extension reads the structure of forms on the web pages you visit. When you submit a form, it can record the field labels, not the values you typed, and save the login you typed: it asks first by default, and an option that is off by default saves it without asking.
- What you give it is stored in your browser. The vault is encrypted; settings and the optional diagnostic log are not.
- The project has no server, no accounts, no analytics and no ads.
- The only network destinations are https://app.addy.io and https://app.simplelogin.io, and only the one of the service whose account you connect. That service then receives your API key and the address of each site you create an alias for.

What it does not do

- It does not make you anonymous. It does not hide your IP address, fingerprint, DNS lookups, cookies or network traffic. It is not a VPN or a tracker blocker.
- It does not stop a site from keeping what you sent, or from collecting what you type yourself.
- The record of submitted fields is cleaned, but that is not a guarantee: a field label can still carry a name, an address or other short text.
- A hostile page can still capture a value written into a field you cannot see. See the limitations page.
- Forms added after the page loads are not in the popup and are not filled automatically; only the buttons in the page work on them. Forms inside frames are not detected.
- It does not create passkeys for websites, use biometrics to release data, or sync between devices.

Free and open source (AGPL-3.0): https://github.com/icaromol/identity-firewall

### Other fields

| Field | Proposal |
| --- | --- |
| Category | Privacy & Security (pick from the dashboard list) |
| Language | English |
| Homepage URL | <https://github.com/icaromol/identity-firewall> |
| Support URL | <https://github.com/icaromol/identity-firewall/issues> |
| Mature content | No |
| Store icon | 128x128 PNG, with the artwork at 96x96 and transparent padding. [`public/icon/128.png`](../../public/icon/128.png) has the artwork at 110x102 |

## Privacy practices tab

Fields: <https://developer.chrome.com/docs/webstore/cws-dashboard-privacy>.

### Single purpose

Control which identity data a website's forms receive from you: detect the fields, let you choose per field what to send, and fill them with that choice, including the login and e-mail alias for that site.

### Permission justifications

Source: [`wxt.config.ts`](../../wxt.config.ts), [`entrypoints/content.ts`](../../entrypoints/content.ts) and [permissions](../permissions.md).

| Permission | Justification to paste |
| --- | --- |
| `storage` | Stores the encrypted vault, the settings and an optional diagnostic log in the browser, and keeps short-lived state (the unlock key, forms found in this session, a login waiting to be saved) in session storage. |
| `activeTab` | When the user opens the popup, reads the address of the current tab so the popup shows the form, rules and logins for that site. No access to other tabs. |
| `idle` | Learns when the computer is idle or the screen is locked, to lock the vault automatically. |
| Host permission `https://app.addy.io/*` (optional) | Requested only when the user chooses addy.io and presses "Authorise access to app.addy.io", before pasting the API key. The background calls the addy.io API with the user's own API key to create, find and disable e-mail aliases. "Disconnect addy.io" removes the permission. |
| Host permission `https://app.simplelogin.io/*` (optional) | Requested only when the user chooses SimpleLogin and presses "Authorise access to app.simplelogin.io", before pasting the API key. The background calls the SimpleLogin API with the user's own API key to create, find and disable e-mail aliases. "Disconnect SimpleLogin" removes the permission. Only one of the two services is connected at a time, and connecting one gives up the other's permission. |
| Content script on `http://*/*` and `https://*/*` | Forms can be on any website and the addresses are not known in advance. The script reads form structure (types, names, ids, labels), reads it again when the page changes so that forms added later get buttons, writes the values the user approved or allowed by rule, and on submit records field labels and captures the login typed: by default the user is asked before it is saved, and an option that is off by default saves it without asking. Once a vault exists, it draws a small button beside each field it recognizes and a "Fill with ID Firewall" button above the form; these buttons only write an alias or a fake value, never real data. It makes no network requests. |

### Remote code

No. All code is in the package. The extension loads no remote scripts.

### Data usage

Google asks for disclosure even when data stays on the device (<https://developer.chrome.com/docs/webstore/program-policies/user-data-faq>).

| Data type | Tick | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | The profile the user saves: name, birth date, national ID, gender, e-mail, phone, website, address, company and job title |
| Health information | No | |
| Financial and payment information | No | No card or payment field is recognized. Passwords of banking sites count as authentication information |
| Authentication information | Yes | Saved logins and passwords, the API key of the alias service (addy.io or SimpleLogin) |
| Personal communications | No | |
| Location | No | No geolocation. A postal address is listed under personally identifiable information |
| Web history | Yes | Sites with forms, sites with an identity, the disclosure and submission records, the optional log. Site addresses go to the connected alias service (addy.io or SimpleLogin) when the user creates an alias |
| User activity | Yes | Records which fields were submitted in a form (no keystroke logging, no click or scroll tracking). Judgement call: declared to be on the safe side |
| Website content | Yes | Reads form structure and labels |

Certifications, all three true for the code in this repository:

- Does not sell or transfer user data to third parties outside the approved use cases.
- Does not use or transfer user data for purposes unrelated to the single purpose.
- Does not use or transfer user data to determine creditworthiness or for lending.

### Privacy policy URL

<https://github.com/icaromol/identity-firewall/blob/main/PRIVACY.md>

The policy rules require an affirmative Limited Use statement on a page of the project (<https://developer.chrome.com/docs/webstore/program-policies/policies>). `PRIVACY.md` has it under "Limited Use".

The first screen of the popup shows the data handling in plain words and needs an explicit accept before a vault can be created ([ADR-031](../adr/ADR-031-first-run-consent.md)).

## Test instructions for reviewers

No account is needed. Open the toolbar popup, press "I understand and accept" on the privacy statement, create a vault with any passphrase of 12 or more characters, fill in personal data in the Dashboard, then open a page with a signup form and answer per field in the popup. Aliases need an addy.io or SimpleLogin account (free) and its API key.

## Screenshots

Five images in [screenshots/](screenshots/), 1280x800, light theme, made-up data only:

1. [`01-in-page-menu.png`](screenshots/01-in-page-menu.png): the button beside the e-mail field and its menu offering Alias and Fake, on a signup form (the alias service is faked locally; nothing leaves the machine).
2. [`02-popup.png`](screenshots/02-popup.png): the whole popup on that form, with a different answer chosen per field (Real, Fake, Nothing), on a plain white page.
3. [`03-dashboard-overview.png`](screenshots/03-dashboard-overview.png): Dashboard, one card per site with what it received.
4. [`04-personal-data.png`](screenshots/04-personal-data.png): Dashboard, Personal data with the default rule per field.
5. [`05-backup.png`](screenshots/05-backup.png): Dashboard, Backup.

They come from the built extension in Chromium. After `pnpm build`, run `node scripts/store-screenshots.mjs` to take them again; the script uses a throwaway profile and local pages only. Look at every image after a run, as the script does not check them.

Optional promo images, not made: 440x280 small tile, 1400x560 marquee.
