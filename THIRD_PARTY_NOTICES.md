# Third-party notices

This project is licensed under [AGPL-3.0](LICENSE). The material below comes from other authors. Where the origin or the license cannot be established, the entry says "not verified" instead of guessing.

The built extension carries [`LICENSE`](LICENSE) (as `LICENSE.txt`) and the full third-party license texts, from [`public/THIRD_PARTY_LICENSES.txt`](public/THIRD_PARTY_LICENSES.txt).

## Fonts

Declared in [`assets/theme.css`](assets/theme.css), stored in `assets/fonts/` and included in the extension. Each file is byte-identical (same SHA-256) to the Latin subset published in the Fontsource package below.

| File | Verified source | License |
| --- | --- | --- |
| `gabarito-700.woff2` | [`@fontsource/gabarito` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/gabarito@5.2.8/files/gabarito-latin-700-normal.woff2). Copyright 2023 The Gabarito Project Authors (<https://github.com/naipefoundry/gabarito>) | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/gabarito@5.2.8/LICENSE) |
| `plus-jakarta-sans-400.woff2` | [`@fontsource/plus-jakarta-sans` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-400-normal.woff2). Copyright 2020 The Plus Jakarta Sans Project Authors (<https://github.com/tokotype/PlusJakartaSans>) | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/LICENSE) |
| `plus-jakarta-sans-500.woff2` | [`@fontsource/plus-jakarta-sans` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-500-normal.woff2). Same copyright | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/LICENSE) |

## Icons

| Item | Verified source | License |
| --- | --- | --- |
| In-app icons, from the [`@lucide/vue`](https://lucide.dev) package | Lucide | ISC. Some Lucide icons derive from Feather and are MIT, Copyright (c) 2013-present Cole Bemis |
| Extension icon: `public/icon/16.png`, `32.png`, `48.png`, `96.png`, `128.png` | Made for this project, with the rest of the artwork in [`brand/`](brand/) | [AGPL-3.0](LICENSE), as the project |

## Code included in the built extension

The direct `dependencies` in [`package.json`](package.json), their packages that end up in the bundle, and the helpers the build tools copy into it. Versions are the installed ones at the time of writing; [`pnpm-lock.yaml`](pnpm-lock.yaml) is the source of truth.

| Package | Version | License |
| --- | --- | --- |
| [`@lucide/vue`](https://lucide.dev) | 1.94.0 | ISC (with MIT for the Feather-derived icons) |
| [`@noble/hashes`](https://paulmillr.com/noble/) | 2.5.1 | MIT |
| [`papaparse`](https://www.papaparse.com) | 5.7.2 | MIT |
| [`pinia`](https://pinia.vuejs.org) | 4.1.1 | MIT |
| [`vue`](https://vuejs.org/) and `@vue/reactivity`, `runtime-core`, `runtime-dom`, `shared` | 3.5.48 | MIT |
| [`zod`](https://zod.dev) | 4.6.7 | MIT |
| [`wxt`](https://wxt.dev) and `@wxt-dev/browser` (runtime helpers) | 0.21.5 / 0.2.7 | MIT |
| [`tailwindcss`](https://tailwindcss.com) (base styles in the CSS) | 4.3.5 | MIT |
| [`vite`](https://vite.dev) (module preload helper) | 8.4.4 | MIT |
| [`@vitejs/plugin-vue`](https://github.com/vitejs/vite-plugin-vue) (component helper) | 6.0.8 | MIT |

The other `devDependencies` (Vitest, Playwright, Biome, TypeScript and so on) build and test the extension and are not part of it.

| Item | Verified source | License |
| --- | --- | --- |
| Identity country data and generator, [`shared/persona/`](shared/persona/) | Adapted from the [Aliasfill](https://github.com/PierreEbele/Aliasfill) extension's country sheets (`data/*.js`) and `generator.js`, rewritten in TypeScript. The lists of names, streets, towns, postcodes and the reserved phone ranges with their sources come from there; the second German phone block was corrected to the published 0176 040690 00 to 99. Brazil's sheet follows the same format, with its own names and real CEPs from a list of Brazilian postcodes and streets. The license text is in `public/THIRD_PARTY_LICENSES.txt` and below | MIT, Copyright (c) 2026 Aliasfill contributors, Throwaway Mail contributors and Fable contributors |

## Reference code

| Item | Verified source | License |
| --- | --- | --- |
| SimpleLogin client, [`background/alias/simpleLogin.ts`](background/alias/simpleLogin.ts) | Written from [SimpleLogin's API documentation](https://github.com/simple-login/app/blob/master/docs/api.md), with the Aliasfill extension's SimpleLogin and addy.io clients read as a reference for which calls to make. The code is a new TypeScript implementation and nothing was copied, so the license text is not in `public/THIRD_PARTY_LICENSES.txt`. The notice is kept here as credit | MIT, Copyright (c) 2026 Aliasfill contributors, Throwaway Mail contributors and Fable contributors |

The Aliasfill license, in full, for both entries:

```text
MIT License

Copyright (c) 2026 Aliasfill contributors
Copyright (c) 2026 Throwaway Mail contributors
Copyright (c) 2026 Fable contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Repository files that are not in the extension

| Item | Verified source | License |
| --- | --- | --- |
| [`.claude/skills/brandkit`](.claude/skills/brandkit/SKILL.md) | Identical to [`Leonxlnx/taste-skill`, `skills/brandkit/SKILL.md`](https://github.com/Leonxlnx/taste-skill/blob/d1a14056699c77cf98dbb29212eb46f6f35b5629/skills/brandkit/SKILL.md) | [MIT](.claude/skills/brandkit/LICENSE), Copyright (c) 2026 Leonxlnx |
| [`.claude/skills/design-taste-frontend`](.claude/skills/design-taste-frontend/SKILL.md) | Identical to [`Leonxlnx/taste-skill`, `skills/taste-skill/SKILL.md`](https://github.com/Leonxlnx/taste-skill/blob/eaf4067581e6098837f5ca08ee535670b8a9a0b9/skills/taste-skill/SKILL.md) | [MIT](.claude/skills/design-taste-frontend/LICENSE), Copyright (c) 2026 Leonxlnx |
| Lettering of the logos in [`brand/`](brand/) | Outlines converted from [Gabarito](https://github.com/google/fonts/tree/main/ofl/gabarito) at weight 800 (the font file in the extension is the 700 weight, under Fonts; the website in [`site/`](site/) installs it from [`@fontsource/gabarito`](https://fontsource.org/fonts/gabarito) 6.0.0 and serves it, with its license). Copyright 2023 The Gabarito Project Authors (<https://github.com/naipefoundry/gabarito>) | [SIL OFL 1.1](https://github.com/google/fonts/blob/main/ofl/gabarito/OFL.txt) |
| Lettering of the in-page button, menu and save notice (`brand/formmask-fill-label.svg`, `brand/formmask-glyphs.json`, `brand/formmask-glyphs-regular.json`) | Outlines converted from [`assets/fonts/gabarito-700.woff2`](assets/fonts/) (see Fonts) for the bold table, and from the 400 weight of [`@fontsource/gabarito`](https://fontsource.org/fonts/gabarito) 6.0.0 for the regular table and the button label. Copyright 2023 The Gabarito Project Authors (<https://github.com/naipefoundry/gabarito>) | [SIL OFL 1.1](https://github.com/google/fonts/blob/main/ofl/gabarito/OFL.txt) |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | [Contributor Covenant 3.0](https://www.contributor-covenant.org/version/3/0/), adapted (changes listed in the file) | CC BY-SA 4.0 |
| [`LICENSE`](LICENSE) | [GNU AGPL 3.0](https://www.gnu.org/licenses/agpl-3.0.html), Copyright (C) 2007 Free Software Foundation | Verbatim copies permitted, as the text itself states |
