# Firefox Add-ons (AMO) listing (draft)

Draft only. Nothing here is published. Open items are in [pending.md](pending.md); several of them block submission.

Requirements were read on 2026-12-26 from the pages linked in each section. Check them again before submitting.

## Listing

Fields: <https://extensionworkshop.com/documentation/publish/submitting-an-add-on/>, <https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/>.

| Field | Proposal |
| --- | --- |
| Name | Identity Firewall |
| Add-on URL (slug) | `identity-firewall`, if free |
| Categories (up to 2) | Privacy & Security |
| License | GNU Affero General Public License v3.0 only (`AGPL-3.0-only`, <https://mozilla.github.io/addons-server/topics/api/licenses.html>) |
| Homepage | <https://github.com/icaromol/identity-firewall> |
| Support site | <https://github.com/icaromol/identity-firewall/issues> |
| Privacy policy | Tick "This add-on has a privacy policy" and paste the text of [PRIVACY.md](../../PRIVACY.md) |
| Platforms | Firefox for desktop only. Android is not tested |

### Summary

Decide what each website gets to know about you: for every form field send your real data, a fake value or nothing. Encrypted vault in your browser, optional addy.io e-mail aliases, no project server.

200 of 250 characters.

### Description

Identity Firewall lets you decide what each website gets to know about you. When a page has a form, you answer per field: send your real value, send a fake one that stays the same for that site, or send nothing.

Features

- Encrypted vault kept in your browser, unlocked with a passphrase of at least 12 characters. It locks itself after inactivity (30 seconds by default).
- Recognizes the fields of a full profile in forms: first and last name, birth date, national ID, gender, e-mail, phone, website, address, company and job title.
- Your real data is written into a page only after you click, unless you turn on the opt-in setting.
- Once you have created a vault, a small button beside each field it recognizes and a "Fill with ID Firewall" button above the form. They only write an alias or a fake value, never your real data.
- National ID numbers are never faked: you either send the real one or nothing.
- Rules: set a default answer per kind of data.
- Safe Mode asks about every field on a built-in list of government and financial domains (the list is not complete), and on any site you choose.
- Saves and fills logins per site, and generates random passwords.
- Keeps a record of what each site received and which form fields you submitted. It records field labels, not the values you typed.
- Optional e-mail aliases, one per site, through your own addy.io account.
- Encrypted backup file that restores into an empty vault, or merges into an existing one after a preview.

What data it handles

- The extension reads the structure of forms on the web pages you visit. When you submit a form, it can record the field labels, not the values you typed, and save the login you typed: it asks first by default, and an option that is off by default saves it without asking.
- What you give it is stored in your browser. The vault is encrypted; settings and the optional diagnostic log are not.
- The project has no server, no accounts, no analytics and no ads.
- The only network destination is https://app.addy.io, and only if you connect your own addy.io account. addy.io then receives your API key and the address of each site you create an alias for.

What it does not do

- It does not make you anonymous. It does not hide your IP address, fingerprint, DNS lookups, cookies or network traffic. It is not a VPN or a tracker blocker.
- It does not stop a site from keeping what you sent, or from collecting what you type yourself.
- The record of submitted fields is cleaned, but that is not a guarantee: a field label can still carry a name, an address or other short text.
- A hostile page can still capture a value written into a field you cannot see.
- Forms added after the page loads are not in the popup and are not filled automatically; only the buttons in the page work on them. Forms inside frames are not detected.
- It does not create passkeys for websites, use biometrics to release data, or sync between devices.
- Unlocking the vault with a passkey is not available in Firefox.

Free and open source (AGPL-3.0): https://github.com/icaromol/identity-firewall

## Manifest keys

Set in [`wxt.config.ts`](../../wxt.config.ts) for the Firefox build only, and checked in `tests/unit/manifestStore.test.ts`. The declaration was compared with the code: the only request that leaves the browser is `background/alias/addy.ts`, which sends the API key in the `Authorization` header and the site address in the alias description (`Identity Firewall: <address>`).

```json
"browser_specific_settings": {
  "gecko": {
    "id": "identity-firewall@icaromol.github.io",
    "strict_min_version": "140.0",
    "data_collection_permissions": {
      "required": ["none"],
      "optional": ["authenticationInfo", "browsingActivity"]
    }
  }
}
```

- **ID.** Email-like string, 80 characters or less (<https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings>, <https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/>). Optional for the current Manifest V2 build (AMO generates one if it is missing) and required for Manifest V3. Recommended to set it before the first submission, because it cannot be changed after the first signed version.
- **Data collection.** Required: every new extension must declare it. "Transmission" means data handled outside the add-on or the local browser (<https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/>, <https://extensionworkshop.com/documentation/publish/add-on-policies/>).
  - Nothing is sent unless the user connects addy.io, hence `required: none`.
  - `authenticationInfo`: the addy.io API key, sent with each request.
  - `browsingActivity`: the site's address, saved as the alias description.
  - Optional data permissions are not granted by default. The extension requests them with `permissions.request({ origins, data_collection })` when the user presses Authorise for addy.io: one call, so the origin and both data permissions share the same click. Without the data permissions on Firefox, addy.io counts as not authorised, and disconnecting removes both. Chrome requests only the origin.
- **`strict_min_version` 140.** Below it Firefox has no built-in consent screen and the extension would need its own.
- **Open question.** Filling a form hands values to the web site the user is on, at the user's direction. This draft does not count it as collection by the add-on. A stricter reading would add `personallyIdentifyingInfo` and `authenticationInfo` to `required`.

## Reviewer notes

Testing: no account is needed. Open the popup, press "I understand and accept" on the privacy statement, create a vault with any passphrase of 12 or more characters, fill in personal data in the Dashboard, open a page with a signup form and answer per field. Aliases need a free addy.io account and its API key.

Permissions: `storage` (vault, settings, log, session state), `activeTab` (address of the current tab when the popup is opened), `idle` (auto-lock), `https://app.addy.io/*` (optional, requested on "Authorise access to app.addy.io"), content script on `http` and `https` pages (read form structure, read it again when the page changes so that forms added later get buttons, fill approved values, record field labels on submit, capture the login typed; by default the user is asked before it is saved, and an option that is off by default saves it without asking). Once a vault exists, it draws a small button beside each field it recognizes and a "Fill with ID Firewall" button above the form; these buttons only write an alias or a fake value, never real data.

## Source code submission

Required, because the build bundles and minifies the code (<https://extensionworkshop.com/documentation/publish/source-code-submission/>). `pnpm zip:firefox` writes both the add-on zip and the sources zip in `.output/`.

Build instructions to paste:

```text
Node.js 24, pnpm 12.18.0 (https://pnpm.io/installation)
pnpm install --frozen-lockfile
pnpm zip:firefox
Output: .output/firefox-mv2/
```

A build from the sources zip must match the uploaded one. Tailwind scans only `components/` and `entrypoints/` (`@source` in each `style.css`), so files that the sources zip leaves out cannot change the CSS. After `pnpm zip:firefox`, run `node scripts/check-sources-build.mjs`: it unpacks the sources zip into a temporary directory, installs with the frozen lockfile, builds for Firefox and fails on any file that differs from `.output/firefox-mv2/`.

State the operating system used for the upload build. The reviewers' default is Ubuntu 24.04 ARM64 with Node 24.14.0.

## Screenshots to take

1280x800 recommended (1.6:1). Use made-up data only, in Firefox.

1. Popup on a signup form, with a different answer chosen per field.
2. The same form filled after Submit.
3. Dashboard: what each site received.
4. Dashboard: Personal Data with the default rule per field.
5. Popup showing Safe Mode on a financial or government domain.
6. Connect addy.io and an alias created for a site.
