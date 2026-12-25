# Third-party notices

This project is licensed under [AGPL-3.0](LICENSE). The material below comes from other authors. Where the origin or the license cannot be determined from files in this repository, the entry says "not verified" instead of guessing.

## Fonts

Declared in [`assets/theme.css`](assets/theme.css) and stored in `assets/fonts/`. The font files carry no license text in the repository, so the source and license of each are not verified.

| File | Family and weight (from `theme.css`) | Source | License |
| --- | --- | --- | --- |
| `manrope-700.woff2` | Manrope 700 | not verified | not verified |
| `plus-jakarta-sans-400.woff2` | Plus Jakarta Sans 400 | not verified | not verified |
| `plus-jakarta-sans-500.woff2` | Plus Jakarta Sans 500 | not verified | not verified |

## Icons

| Item | Source | License |
| --- | --- | --- |
| In-app icons, from the [`@lucide/vue`](https://lucide.dev) package (see the production dependencies below) | Lucide | ISC. Some Lucide icons derive from Feather and are MIT, Copyright (c) 2013-present Cole Bemis. Both texts are in the package's `LICENSE` |
| Extension icon: `public/icon/16.png`, `32.png`, `48.png`, `96.png`, `128.png` | not verified | not verified |

## Production dependencies

The direct `dependencies` in [`package.json`](package.json). Versions and licenses are those declared in each installed package's `package.json`. Their own dependencies are pinned in [`pnpm-lock.yaml`](pnpm-lock.yaml) and are not listed here.

| Package | Version | License |
| --- | --- | --- |
| [`@lucide/vue`](https://lucide.dev) | 1.39.0 | ISC (with MIT for the Feather-derived icons) |
| [`@noble/hashes`](https://paulmillr.com/noble/) | 2.4.0 | MIT |
| [`pinia`](https://pinia.vuejs.org) | 4.0.3 | MIT |
| [`vue`](https://vuejs.org/) | 3.5.42 | MIT |
| [`zod`](https://zod.dev) | 4.6.6 | MIT |

Development tools (WXT, Vite, Vitest, Playwright, Biome, Tailwind CSS and the others in `devDependencies`) are used to build and test the extension. They are not listed because they are not part of the extension's code, but their licenses are available in their packages.

## Skills in `.claude/skills`

These are instruction files for a coding assistant used while working on the repository. They are not part of the built extension. None of the files states an author or a license, so the origin and license of each are not verified.

| Skill | Origin | License |
| --- | --- | --- |
| `brandkit` | not verified | not verified |
| `design-taste-frontend` | not verified | not verified |
| `no-ai-slop` | not verified | not verified |
| `phase-recap` | not verified (it refers to this repository's `docs/changelog/`) | not verified |
