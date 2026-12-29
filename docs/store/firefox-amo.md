# Firefox Add-ons (AMO) listing (draft)

Draft only. Nothing here is published. Open items are in [pending.md](pending.md).

Requirements were read on 2026-12-26 from the pages linked in each section. Check them again before submitting.

## Listing

Fields: <https://extensionworkshop.com/documentation/publish/submitting-an-add-on/>, <https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/>.

| Field | Proposal |
| --- | --- |
| Name | Identity Firewall, from the manifest ([`public/_locales/`](../../public/_locales/)) |
| Add-on URL (slug) | `identity-firewall`, if free |
| Categories (up to 2) | Privacy & Security |
| License | GNU Affero General Public License v3.0 only (`AGPL-3.0-only`, <https://mozilla.github.io/addons-server/topics/api/licenses.html>) |
| Homepage | <https://github.com/icaromol/identity-firewall> |
| Support site | <https://github.com/icaromol/identity-firewall/issues> |
| Privacy policy | Tick "This add-on has a privacy policy" and paste the text of [PRIVACY.md](../../PRIVACY.md) |
| Platforms | Firefox for desktop only. Android is not tested |

### Summary, description and captions

The copy is in [listing-en.md](listing-en.md) (English) and [listing-pt-BR.md](listing-pt-BR.md) (Brazilian Portuguese): use the AMO summary and the AMO variant of the description. Icon and screenshots are in [images/](images/).

## Manifest keys

Set in [`wxt.config.ts`](../../wxt.config.ts) for the Firefox build only, and checked in `tests/unit/manifestStore.test.ts`. The declaration was compared with the code: the only requests that leave the browser are `background/alias/addy.ts` (API key in the `Authorization` header) and `background/alias/simpleLogin.ts` (API key in the `Authentication` header), and both send the site address in the alias description or note (`Identity Firewall: <address>`). The values are listed once in `shared/aliasProviders.ts`, which the manifest reads.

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
  - Nothing is sent unless the user connects addy.io or SimpleLogin, hence `required: none`.
  - `authenticationInfo`: the API key of the connected service, sent with each request.
  - `browsingActivity`: the site's address, saved as the alias description (addy.io) or note (SimpleLogin).
  - Both services declare the same two, so the list does not change with the provider.
  - Optional data permissions are not granted by default. The extension requests them with `permissions.request({ origins, data_collection })` when the user presses Authorise for the service they chose: one call, so the origin and both data permissions share the same click. Without the data permissions on Firefox, the service counts as not authorised, and disconnecting removes both. When one service replaces the other, only the old origin is removed; the data permissions stay until disconnect. Chrome requests only the origin.
- **`strict_min_version` 140.** Below it Firefox has no built-in consent screen and the extension would need its own.
- **Open question.** Filling a form hands values to the web site the user is on, at the user's direction. This draft does not count it as collection by the add-on. A stricter reading would add `personallyIdentifyingInfo` and `authenticationInfo` to `required`.

## Reviewer notes

Testing: no account is needed. Open the popup, press "I understand and accept" on the privacy statement, create a vault with any passphrase of 12 or more characters, fill in personal data in the Dashboard, open a page with a signup form and answer per field. Aliases need a free addy.io or SimpleLogin account and its API key.

Permissions: `storage` (vault, settings, log, session state), `activeTab` (address of the current tab when the popup is opened), `idle` (auto-lock), `https://app.addy.io/*` and `https://app.simplelogin.io/*` (both optional; each is requested only when the user chooses that service and presses "Authorise access to" its host; only one service is connected at a time, and connecting one gives up the other's permission), content script on `http` and `https` pages (read form structure, read it again when the page changes so that forms added later get buttons, fill approved values, record field labels on submit, capture the login typed; by default the user is asked before it is saved, and an option that is off by default saves it without asking). Once a vault exists, it draws a small button beside each field it recognizes and a "Fill with ID Firewall" button above the form; these buttons only write an alias, a generated value or an identity's made-up values, never real data.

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

## Screenshots

1280x800 recommended (1.6:1). The five images in [screenshots/](screenshots/) (listed in [chrome-web-store.md](chrome-web-store.md#screenshots)) can be used here. They were taken in Chromium, not Firefox.
