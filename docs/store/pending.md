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
| Firefox build is not tested in a browser | Both the listing and the reviewer will exercise it |
| Firefox build is Manifest V2 | Accepted by AMO today; decide whether to move to V3 before the first release |

## `web-ext lint` on the Firefox build

`web-ext` 10.10.0 on `.output/firefox-mv2`, 2026-12-26: 0 errors, 6 warnings. Recorded only. The two manifest warnings (`MISSING_ADDON_ID`, `MISSING_DATA_COLLECTION_PERMISSIONS`) were fixed afterwards by setting the gecko ID and the data declaration; the lint was not run again.

| Warning | Where | Origin |
| --- | --- | --- |
| `DANGEROUS_EVAL` (3) | `content-scripts/content.js`, `background.js`, interface chunk | `zod`: the probe in `v4/core/util.js` (`allowsEval`) that tests whether `Function` can be called |
| `UNSAFE_VAR_ASSIGNMENT` (`innerHTML`) | interface chunk | `@vue/runtime-dom`: `insertStaticContent` |

## Licenses that could not be verified

| Item | What is missing |
| --- | --- |
| `.claude/skills/no-ai-slop` | No author or license in the file. It cites [Peter Yang's `/no-ai-slop` skill](https://creatoreconomy.so/p/use-my-no-ai-slop-skill-to-remove-20-ai-slop-patterns) (original pattern list; repository [`petergyang/no-ai-slop`](https://github.com/petergyang/no-ai-slop) (MIT, Copyright (c) 2026 Peter Yang)) and [a gist by archvalmiki](https://gist.github.com/archvalmiki/1aecb1b1be01f0ae77ce95e7a13aa449) (basis of the 3-phase process; license not checked). The text is not a literal copy of either. Confirm who wrote it and under which license |
| `.claude/skills/phase-recap` | Added by the maintainer and specific to this repository, but states no author or license. Confirm |

Neither is part of the extension.

## Decisions taken in the drafts

- Data collection: forms filled at the user's direction are not counted as collection (see the open question in [firefox-amo.md](firefox-amo.md)).
- Chrome "User activity" is ticked, to be on the safe side.
- Gecko ID `identity-firewall@icaromol.github.io` is set in the manifest and cannot be changed after the first signed version.
- Manifest `name` is `Identity Firewall` and `description` is the Chrome summary.
