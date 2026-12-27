# Open items before a store submission

None of these was changed here. Each needs the maintainer's decision.

## Blocks submission

| Item | Store | Detail |
| --- | --- | --- |
| Version is `0.0.0` | both | Chrome rejects a version made only of zeros (<https://developer.chrome.com/docs/extensions/reference/manifest/version>) |
| No code asking for the optional data permissions | AMO | `data_collection_permissions` is set with an `optional` list ([firefox-amo.md](firefox-amo.md)), but nothing calls `permissions.request({ data_collection })` when the user connects addy.io |
| Screenshots | both | Chrome needs at least one |

## Should be fixed

| Item | Detail |
| --- | --- |
| Extension icon is the WXT template logo | License is fine (MIT), but it is another project's mark, and Chrome asks for a 96x96 artwork inside 128x128 |
| Firefox build is only partly tested in a browser | `pnpm test:firefox` covers the popup, the buttons in the page and addy.io aliases. It does not exercise the Dashboard screens, saving a login, backup or auto-lock, and CI does not run it |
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
