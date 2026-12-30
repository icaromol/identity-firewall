# Chrome Web Store listing (draft)

Draft only. Nothing here is published. Open items are in [pending.md](pending.md).

Requirements were read on 2026-12-26 from the pages linked in each section. Check them again before submitting.

## Store listing tab

Fields and image sizes: <https://developer.chrome.com/docs/webstore/cws-dashboard-listing>, <https://developer.chrome.com/docs/webstore/images>. Listing rules: <https://developer.chrome.com/docs/webstore/program-policies/listing-requirements>.

### Name, summary and description

The copy is in [listing-en.md](listing-en.md) (English) and [listing-pt-BR.md](listing-pt-BR.md) (Brazilian Portuguese). Name and summary are not typed in the dashboard: they come from the manifest, which reads [`public/_locales/`](../../public/_locales/) (<https://developer.chrome.com/docs/extensions/reference/manifest/name>, <https://developer.chrome.com/docs/extensions/reference/manifest/description>). The description is pasted, once per language.

### Other fields

| Field | Proposal |
| --- | --- |
| Category | Privacy & Security (pick from the dashboard list) |
| Language | English; Portuguese (Brazil) for the listing only, the interface is in English |
| Homepage URL | <https://github.com/icaromol/formmask> |
| Support URL | <https://github.com/icaromol/formmask/issues> |
| Mature content | No |
| Store icon | [`images/icon-128.png`](images/icon-128.png): 128x128 PNG, artwork 96 wide, transparent padding. The package icon [`public/icon/128.png`](../../public/icon/128.png) has the same measure |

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
| Content script on `http://*/*` and `https://*/*` | Forms can be on any website and the addresses are not known in advance. The script reads form structure (types, names, ids, labels), reads it again when the page changes so that forms added later get buttons, writes the values the user approved or allowed by rule, and on submit records field labels and captures the login typed: a notice on the page offers Save and Discard and saves it after a few seconds. A button on password fields generates a random password. Once a vault exists, it draws a small button beside each field it recognizes and a "Fill with FormMask" button above the form; these buttons only write an alias, a generated value or an identity's made-up values, never real data. It makes no network requests. |

### Remote code

No. All code is in the package. The extension loads no remote scripts.

### Data usage

Google asks for disclosure even when data stays on the device (<https://developer.chrome.com/docs/webstore/program-policies/user-data-faq>).

| Data type | Tick | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | The profile the user saves: name, birth date, national ID, gender, e-mail, phone, website, address, company and job title, and the made-up data of the identities the user creates (not real data) |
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

<https://github.com/icaromol/formmask/blob/main/PRIVACY.md>

The policy rules require an affirmative Limited Use statement on a page of the project (<https://developer.chrome.com/docs/webstore/program-policies/policies>). `PRIVACY.md` has it under "Limited Use".

The first screen of the popup links to the Dashboard, which shows the data handling in plain words and needs an explicit accept before a vault can be created ([ADR-031](../adr/ADR-031-first-run-consent.md)).

## Test instructions for reviewers

No account is needed. Open the toolbar popup, press "Read and accept", press "I have read and accept" on the Dashboard page that opens, open the popup again, create a vault with any passphrase of 12 or more characters, fill in personal data in the Dashboard (or create an identity in its Identities tab and answer a field with ID), then open a page with a signup form and answer per field in the popup. Aliases need an addy.io or SimpleLogin account (free) and its API key.

## Images

In [images/](images/), made-up data only:

| File | Size | Where |
| --- | --- | --- |
| `screenshot-01-in-page-menu.png` to `screenshot-05-backup.png` | 1280x800 | Screenshots, with a title. Captions are in the listing files |
| `icon-128.png` | 128x128 | Store icon |
| `promo-small-440x280.png` | 440x280 | Small promo tile |
| `promo-marquee-1400x560.png` | 1400x560 | Marquee (optional) |

The untitled screenshots are in [screenshots/](screenshots/):

1. [`01-in-page-menu.png`](screenshots/01-in-page-menu.png): the button beside the e-mail field and its menu offering Alias, Generated and ID, on a signup form (the alias service is faked locally; nothing leaves the machine).
2. [`02-popup.png`](screenshots/02-popup.png): the whole popup on that form, with a different answer chosen per field (Real, Generated, Nothing), on a plain white page.
3. [`03-dashboard-overview.png`](screenshots/03-dashboard-overview.png): Dashboard, one card per site with what it received.
4. [`04-personal-data.png`](screenshots/04-personal-data.png): Dashboard, Personal data with the default rule per field.
5. [`05-backup.png`](screenshots/05-backup.png): Dashboard, Backup.

To take them again, run `pnpm build`, then `node scripts/store-screenshots.mjs` (the built extension in Chromium, a throwaway profile and local pages only), then `node scripts/store-images.mjs`, which also draws the package icons. Look at every image after a run, as the scripts do not check them.
