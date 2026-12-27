# Open items before a store submission

None of these was changed here. Each needs the maintainer's decision.

## Blocks submission

| Item | Store | Detail |
| --- | --- | --- |
| Version is `0.0.0` | both | Chrome rejects a version made only of zeros (<https://developer.chrome.com/docs/extensions/reference/manifest/version>) |
| Screenshots | both | Chrome needs at least one |

## Should be fixed

| Item | Detail |
| --- | --- |
| Firefox browser tests are not run in CI | `pnpm test:firefox` covers the popup, the buttons in the page, addy.io aliases, the Dashboard, saving a login, backup export and import, and auto-lock, with synthetic data. It is run by hand: CI does not run it |
| Firefox build is Manifest V2 | Accepted by AMO today; decide whether to move to V3 before the first release |

## `web-ext lint` on the Firefox build

`web-ext` 10.10.0 on `.output/firefox-mv2`, 2026-12-27: 0 errors, 0 notices, 5 warnings. Recorded only.

| Warning | Where | Origin |
| --- | --- | --- |
| `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION` | `manifest.json` | `strict_min_version` allows Firefox for Android 140, and `data_collection_permissions` is supported there only from 142 |
| `DANGEROUS_EVAL` (3) | `content-scripts/content.js`, `background.js`, interface chunk | `zod`: the probe in `v4/core/util.js` (`allowsEval`) that tests whether `Function` can be called |
| `UNSAFE_VAR_ASSIGNMENT` (`innerHTML`) | interface chunk | `@vue/runtime-dom`: `insertStaticContent` |

## Decisions taken in the drafts

- Data collection: forms filled at the user's direction are not counted as collection (see the open question in [firefox-amo.md](firefox-amo.md)).
- Chrome "User activity" is ticked, to be on the safe side.
- Gecko ID `identity-firewall@icaromol.github.io` is set in the manifest and cannot be changed after the first signed version.
- Manifest `name` is `Identity Firewall` and `description` is the Chrome summary.
