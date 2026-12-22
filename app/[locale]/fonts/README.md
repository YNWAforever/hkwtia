# Noto Sans TC site subsets

Three disjoint `unicode-range` subsets of the upstream Noto Sans TC variable
font (`wght` 100-900) are served under one `"Noto Sans TC"` family:

- `latin` (~20 KB): ASCII, Latin-1 punctuation, currency, arrows, geometric
  symbols, and the ten CJK characters rendered in the English chrome
  (`中文香港無線科技商會`).
- `core` (~179 KB): CJK punctuation and the CJK characters used by the five
  primary public routes (`/zh`, `/zh/membership`, `/zh/events`,
  `/zh/programmes`, `/zh/partners`), listed in
  `config/noto-tc-core-codepoints.txt`.
- `extended` (~313 KB): every remaining code point from the messages and
  content inventory.

The generated files live in `public/fonts/noto-sans-tc-*.{hash}.woff2` and are
served with a one-year immutable cache header. `app/fonts.css` holds their
`@font-face` rules with `font-display: swap`; `font-manifest.ts` exposes the
hashed URLs and unicode ranges to the root layout and tests.

Every page preloads `latin` at low fetch priority. Chinese pages additionally
preload `core` at low priority; `extended` stays on-demand, so primary routes
do not pay for content-only glyphs. Low-priority preloads start the requests
early without competing with render-blocking CSS or the LCP image, and keep
Lighthouse's render-blocking graph free of the web fonts. This replaces the
Google Fonts CSS, which split Traditional Chinese into 108 unicode-range
shards and caused the Chinese homepage to download 18 files (about 1.12 MB)
on a cold mobile load.

- Upstream source: <https://github.com/google/fonts/blob/b950a7257470b900078f2bf3223823a8602de7e1/ofl/notosanstc/NotoSansTC%5Bwght%5D.ttf>
- Upstream SHA-256: `864727D210D54F2537BBE23B3A839436C3992AF72DE9322AF5270897246BD44F`
- License: SIL Open Font License 1.1, copied to `public/fonts/OFL-NotoSansTC.txt`
- Inventory: all code points in `messages/en.json`, `messages/zh-HK.json`, and
  the text files under `content/`, plus printable ASCII and the UI symbols
  `↗⌕→←↑↓`.
- Regenerate with fontTools 4.69.1 + brotli 1.2.1 and the downloaded upstream
  `NotoSansTC-VF.ttf`:

```sh
node scripts/build-noto-tc-subsets.mjs path/to/NotoSansTC-VF.ttf
```

The script writes the content-hashed WOFF2 files, `app/fonts.css`, and
`font-manifest.ts`, and removes stale WOFF2 files from the old directories.
`tests/unit/wisetech-tokens.test.ts` checks the size budget, the disjoint
range partition, the generated CSS/manifest match, and that every character
in both message bundles exists in the matching font's cmap. Rare glyphs
outside this inventory fall through the CSS stack to the platform's
Traditional Chinese families (`PingFang TC`, `Microsoft JhengHei`, `sans-serif`).
