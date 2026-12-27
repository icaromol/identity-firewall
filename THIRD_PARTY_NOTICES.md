# Third-party notices

This project is licensed under [AGPL-3.0](LICENSE). The material below comes from other authors. Where the origin or the license cannot be established, the entry says "not verified" instead of guessing.

The built extension carries [`LICENSE`](LICENSE) (as `LICENSE.txt`) and the full third-party license texts, from [`public/THIRD_PARTY_LICENSES.txt`](public/THIRD_PARTY_LICENSES.txt).

## Fonts

Declared in [`assets/theme.css`](assets/theme.css), stored in `assets/fonts/` and included in the extension. Each file is byte-identical (same SHA-256) to the Latin subset published in the Fontsource package below.

| File | Verified source | License |
| --- | --- | --- |
| `manrope-700.woff2` | [`@fontsource/manrope` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/manrope@5.2.8/files/manrope-latin-700-normal.woff2). Copyright 2019 The Manrope Project Authors (<https://github.com/sharanda/manrope>) | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/manrope@5.2.8/LICENSE) |
| `plus-jakarta-sans-400.woff2` | [`@fontsource/plus-jakarta-sans` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-400-normal.woff2). Copyright 2020 The Plus Jakarta Sans Project Authors (<https://github.com/tokotype/PlusJakartaSans>) | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/LICENSE) |
| `plus-jakarta-sans-500.woff2` | [`@fontsource/plus-jakarta-sans` 5.2.8](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/files/plus-jakarta-sans-latin-500-normal.woff2). Same copyright | [SIL OFL 1.1](https://cdn.jsdelivr.net/npm/@fontsource/plus-jakarta-sans@5.2.8/LICENSE) |

## Icons

| Item | Verified source | License |
| --- | --- | --- |
| In-app icons, from the [`@lucide/vue`](https://lucide.dev) package | Lucide | ISC. Some Lucide icons derive from Feather and are MIT, Copyright (c) 2013-present Cole Bemis |
| Extension icon: `public/icon/16.png`, `32.png`, `48.png`, `96.png`, `128.png` | Byte-identical to the icons of the [WXT starter template](https://github.com/wxt-dev/wxt/tree/main/templates/vue/public/icon) | [MIT](https://github.com/wxt-dev/wxt/blob/main/LICENSE), Copyright (c) 2023 Aaron |

## Code included in the built extension

The direct `dependencies` in [`package.json`](package.json), their packages that end up in the bundle, and the helpers the build tools copy into it. Versions are the installed ones at the time of writing; [`pnpm-lock.yaml`](pnpm-lock.yaml) is the source of truth.

| Package | Version | License |
| --- | --- | --- |
| [`@lucide/vue`](https://lucide.dev) | 1.94.0 | ISC (with MIT for the Feather-derived icons) |
| [`@noble/hashes`](https://paulmillr.com/noble/) | 2.5.1 | MIT |
| [`pinia`](https://pinia.vuejs.org) | 4.1.1 | MIT |
| [`vue`](https://vuejs.org/) and `@vue/reactivity`, `runtime-core`, `runtime-dom`, `shared` | 3.5.48 | MIT |
| [`zod`](https://zod.dev) | 4.6.7 | MIT |
| [`wxt`](https://wxt.dev) and `@wxt-dev/browser` (runtime helpers) | 0.21.5 / 0.2.7 | MIT |
| [`tailwindcss`](https://tailwindcss.com) (base styles in the CSS) | 4.3.5 | MIT |
| [`vite`](https://vite.dev) (module preload helper) | 8.4.4 | MIT |
| [`@vitejs/plugin-vue`](https://github.com/vitejs/vite-plugin-vue) (component helper) | 6.0.8 | MIT |

The other `devDependencies` (Vitest, Playwright, Biome, TypeScript and so on) build and test the extension and are not part of it.

## Repository files that are not in the extension

| Item | Verified source | License |
| --- | --- | --- |
| [`.claude/skills/brandkit`](.claude/skills/brandkit/SKILL.md) | Identical to [`Leonxlnx/taste-skill`, `skills/brandkit/SKILL.md`](https://github.com/Leonxlnx/taste-skill/blob/d1a14056699c77cf98dbb29212eb46f6f35b5629/skills/brandkit/SKILL.md) | [MIT](.claude/skills/brandkit/LICENSE), Copyright (c) 2026 Leonxlnx |
| [`.claude/skills/design-taste-frontend`](.claude/skills/design-taste-frontend/SKILL.md) | Identical to [`Leonxlnx/taste-skill`, `skills/taste-skill/SKILL.md`](https://github.com/Leonxlnx/taste-skill/blob/eaf4067581e6098837f5ca08ee535670b8a9a0b9/skills/taste-skill/SKILL.md) | [MIT](.claude/skills/design-taste-frontend/LICENSE), Copyright (c) 2026 Leonxlnx |
| `.claude/skills/no-ai-slop` | Author not verified. The file states no author or license. It cites [Peter Yang's `/no-ai-slop` skill](https://creatoreconomy.so/p/use-my-no-ai-slop-skill-to-remove-20-ai-slop-patterns) as the original pattern list and [a gist by archvalmiki](https://gist.github.com/archvalmiki/1aecb1b1be01f0ae77ce95e7a13aa449) as the basis of its 3-phase process. Peter Yang's repository is [`petergyang/no-ai-slop`](https://github.com/petergyang/no-ai-slop) (MIT, Copyright (c) 2026 Peter Yang); the text here is not a literal copy of it or of the gist | not verified (the MIT license of `petergyang/no-ai-slop` is not established to cover this text; the gist license was not checked) |
| `.claude/skills/phase-recap` | not verified. It was added by the maintainer and refers to this repository, but states no author or license | not verified |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | [Contributor Covenant 3.0](https://www.contributor-covenant.org/version/3/0/), adapted (changes listed in the file) | CC BY-SA 4.0 |
| [`LICENSE`](LICENSE) | [GNU AGPL 3.0](https://www.gnu.org/licenses/agpl-3.0.html), Copyright (C) 2007 Free Software Foundation | Verbatim copies permitted, as the text itself states |
