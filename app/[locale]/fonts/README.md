# Noto Sans TC site subsets

Three disjoint `unicode-range` subsets of the upstream Noto Sans TC variable
font (`wght` 100-900) are served under one `"Noto Sans TC"` family by
`next/font/local`:

- `noto-sans-tc-latin-wtia.woff2` (~20 KB): ASCII, Latin-1 punctuation,
  currency, arrows, geometric symbols, and the ten CJK characters rendered in
  the English chrome (`中文香港無線科技商會`).
- `noto-sans-tc-core-wtia.woff2` (~175 KB): CJK punctuation and the CJK
  characters used by the five primary public routes (`/zh`, `/zh/membership`,
  `/zh/events`, `/zh/programmes`, `/zh/partners`), listed in
  `config/noto-tc-core-codepoints.txt`.
- `noto-sans-tc-extended-wtia.woff2` (~317 KB): every remaining code point
  from the messages and content inventory.

They replace the Google Fonts CSS, which split Traditional Chinese into 108
unicode-range shards and caused the Chinese homepage to download 18 files
(about 1.12 MB) on a cold mobile load. The disjoint ranges mean English pages
load only the Latin face, the five primary Chinese routes load Latin + core,
and other Chinese pages add the extended face only when a page contains one of
its characters.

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

The script writes the three WOFF2 files, `unicode-ranges.ts`, and the three
literal `unicode-range` values required by `next/font/local` in
`app/[locale]/layout.tsx`.
`tests/unit/wisetech-tokens.test.ts` checks the size budget, the disjoint
range partition, and that every character in both message bundles exists in
the matching font's cmap. Rare glyphs outside this inventory fall through the
CSS stack to the platform's Traditional Chinese families (`PingFang TC`,
`Microsoft JhengHei`, `sans-serif`).
