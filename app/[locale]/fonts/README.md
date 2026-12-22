# Noto Sans TC site subsets

Disjoint `unicode-range` subsets of the upstream Noto Sans TC variable font
(`wght` 100-900) are served under one `"Noto Sans TC"` family:

- `latin` (~19 KB): ASCII, Latin-1 punctuation, currency, arrows, geometric
  symbols, and the ten CJK characters rendered in the English chrome
  (`中文香港無線科技商會`). Preloaded at low priority on every page.
- `core-*` (one shard per route signature, ~2.6-50 KB each): CJK punctuation and
  every CJK character rendered by the five primary public routes. Each character
  first lands in the shard named by the exact set of routes that render it; small
  shared shards are then folded into the smallest existing superset shard (or the
  all-routes `shared` shard) until each route downloads at most six core files, one
  HTTP/1.1 connection wave per origin. `core-shared` is the only core shard, and it
  is preloaded at low priority together with `latin` on Chinese pages.
- `extended` (~315 KB): every remaining code point from the messages and
  content inventory, fetched on demand when a page renders one of them.

The route inventory lives in `config/noto-tc-route-codepoints.json`: the rendered
CJK code points of `/zh`, `/zh/membership`, `/zh/events`, `/zh/programmes` and
`/zh/partners`. It is collected from the rendered DOM after hydration (text nodes
plus input placeholders) and the streamed server HTML, then extended with the
route's degraded-state copy (`unavailable`, `empty`, `error`, `retry` strings) and
the navigation/announcement labels, so an empty list, a failed load, or an opened
menu never has to fall through to `extended`. Attributes such as `aria-label` and
`alt` are not rendered text, so they do not trigger a font download. Characters
outside this inventory fall through the CSS
stack to the platform's Traditional Chinese families (`PingFang TC`,
`Microsoft JhengHei`, `sans-serif`), or to `extended` when they are part of the
message/content inventory. Refresh the route list when primary-route copy changes
(for example by crawling the five production pages and rewriting each route as a
sorted unicode-range) and rerun the generator.

The generated files live in `public/fonts/noto-sans-tc-*.{hash}.woff2` and are
served with a one-year immutable cache header. `app/fonts.css` holds their
`@font-face` rules with `font-display: swap`; `font-manifest.ts` exposes the
hashed URLs, per-shard unicode ranges and the routes that download each shard to
the root layout and tests. Subsetting trims glyph names, non-Latin name records,
vertical metrics/features (`vhea`, `vmtx`, `vert`, `vrt2`, `vhal`, `vpal`) and
hinting, which are unused by horizontal web text and cost about a kilobyte per
shard.

Per-route cold-load font payload including `latin`:

| Route | Core shards | Payload |
|---|---:|---:|
| `/zh` | 6 | ~179 KiB |
| `/zh/membership` | 6 | ~158 KiB |
| `/zh/events` | 4 | ~112 KiB |
| `/zh/programmes` | 3 | ~86 KiB |
| `/zh/partners` | 3 | ~82 KiB |

Before the route split, every Chinese route downloaded one 179 KB core file
(about 195 KiB with `latin`); the old Google Fonts CSS split Traditional Chinese
into 108 unicode-range shards and downloaded 18 files (about 1.12 MB) on a cold
mobile `/zh` load.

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
`tests/unit/wisetech-tokens.test.ts` checks the per-route payload budgets, the
six-shard ceiling, the disjoint range partition, the generated CSS/manifest
match, that every message character exists in a matching font, and that every
rendered character on each primary Chinese route is covered by a shard that
route downloads.
