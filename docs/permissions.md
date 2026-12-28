# Permissions

The extension asks the browser for three permissions and runs one content script. This
page lists each and why it is needed. The source is [`wxt.config.ts`](../wxt.config.ts) and
[`entrypoints/content.ts`](../entrypoints/content.ts); the Chrome build's `manifest.json`
shows the same values.

## Manifest permissions

| Permission | Why | What it does not give |
|---|---|---|
| `storage` | Keeps the encrypted vault, the settings and the dev log in `storage.local`, and short-lived state (the unlock key, forms detected this session, a captured login not yet saved) in `storage.session`. | It does not sync anything. `storage.local` stays on this device. |
| `activeTab` | Lets the popup read the URL and title of the tab you are looking at, so it knows which site its sections are about. It applies only to the current tab, after you open the extension. | It is not the broader `tabs` permission: no standing view of every open tab, and no "read your browsing history" warning. |
| `idle` | Lets the background process learn when the computer has been idle or its screen has locked, so the vault can auto-lock. | It sees only that state (active, idle or locked), not what you do. It raises no permission warning in Chrome. |

There are no `host_permissions` at install. The content script's match patterns (below)
are what put code on pages.

## Optional permissions

| Permission | When it is asked | Why |
|---|---|---|
| `https://app.addy.io/*` | When you choose addy.io and press **Authorise access to app.addy.io**, before you paste the API key | Lets the background call the addy.io API to create, find and disable your e-mail aliases. **Disconnect addy.io** gives it up. |
| `https://app.simplelogin.io/*` | When you choose SimpleLogin and press **Authorise access to app.simplelogin.io**, before you paste the API key | Lets the background call the SimpleLogin API to create, find and disable your e-mail aliases. **Disconnect SimpleLogin** gives it up. |

They are declared as `optional_host_permissions` in the Chrome build and
`optional_permissions` in the Firefox build. Only one service is connected at a time, and
connecting one gives up the other's permission. They are the only hosts the extension ever calls.

## Content script

One content script is declared:

| Setting | Value | Why |
|---|---|---|
| `matches` | `http://*/*`, `https://*/*` | Forms can be on any site, and a site's address is not known in advance. Only web pages are matched, not `file:`, browser pages or other extensions. |
| `run_at` | `document_idle` | It scans after the page has loaded. |
| Frames | top-level frame only (the default; `all_frames` is not set) | Forms inside iframes are not seen. See [Limitations](limitations.md). |
| World | the content script's own isolated world | The page's scripts cannot call into it or read its variables. |

What the content script does on a page:

- Reads the structure of each form (field types, names, ids, autocomplete hints, labels)
  and reports it to the extension's background process.
- Listens for `submit` events, to record which fields were sent (labels and kind of data, never values) and to
  capture a login from a form that has a password field.
- Writes values into form fields when the background process tells it to, after checking
  that each field is visible.

It makes no network requests. See [Privacy](../PRIVACY.md) for what is stored.

## Extension pages

The manifest also declares the popup (the toolbar icon) and the Dashboard (an options page
that opens in its own tab). These are the extension's own pages and need no extra
permission.

## Not requested

- `tabs`, `cookies`, `history`, `webRequest`, `downloads`, `clipboardRead`,
  `clipboardWrite`, `notifications`, `unlimitedStorage` and `identity`.
- Any `host_permissions` at install, `externally_connectable` entry or `web_accessible_resources`.

The Copy button for a generated password uses the page's clipboard API from the popup, and
the backup and log downloads are saved through the browser's normal download of a file
the Dashboard creates. Neither needs a permission.

The Firefox build is produced from the same configuration. This page was checked against the
Chrome build.
