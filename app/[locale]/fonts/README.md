# Noto Sans TC site subsets

Disjoint `unicode-range` subsets of the upstream Noto Sans TC variable font
(`wght` 100-900) are served under one base `"Noto Sans TC"` family, plus one
route-scoped family per primary Chinese route:

- `latin` (~19 KB): ASCII, Latin-1 punctuation, currency, arrows, geometric
  symbols, and the ten CJK characters rendered in the English chrome
  (`中文香港無線科技商會`). Preloaded at low priority on every page.
- `route-*` (`"Noto Sans TC Home"`, `"Noto Sans TC Membership"`, `"Noto Sans TC
  Events"`, `"Noto Sans TC Programmes"`, `"Noto Sans TC Partners"`, ~52-143 KB):
  every CJK character rendered by one primary Chinese route. Each page renders
  `CoreFontPreloads`, which preloads its route file at low priority; the layout's
  inline script sets `data-core-font` on `<html>` from the pathname before the
  header parses, and `app/fonts.css` switches `--font-sans`, `--font-serif` and
  `--font-display-zh` for that attribute to the route family. One preloaded
  request covers the page's CJK text, so a route never queues several shards
  behind the stylesheets and LCP image.
- `core-*` (one base-family shard per route signature, ~2.6-50 KB each): the same
  five route inventories, partitioned by exact route usage and folded into
  supersets until each route needs at most six shards. The base family serves the
  non-primary Chinese pages (`/zh/news`, `/zh/about`, ...), which keep loading on
  demand; primary routes only fall back to it for glyphs outside their route file.
- `extended` (~315 KB): every remaining code point from the messages and
  content inventory, fetched on demand when a page renders one of them.

The route inventory lives in `config/noto-tc-route-codepoints.json`: the rendered
CJK code points of `/zh`, `/zh/membership`, `/zh/events`, `/zh/programmes` and
`/zh/partners`. It is collected from the rendered DOM after hydration (text nodes
plus input placeholders and image `alt` text, which Chromium shapes while an image
loads) and the streamed server HTML, then extended with the
route's degraded-state copy (`unavailable`, `empty`, `error`, `retry` strings) and
the navigation/announcement labels, so an empty list, a failed load, or an opened
menu never has to fall through to `extended`. Attributes such as `aria-label` are
not painted, so they do not trigger a font download. Characters outside this
inventory fall through the CSS
stack to the platform's Traditional Chinese families (`PingFang TC`,
`Microsoft JhengHei`, `sans-serif`), or to `extended` when they are part of the
message/content inventory. Refresh the route list when primary-route copy changes
(for example by crawling the five production pages and rewriting each route as a
sorted unicode-range) and rerun the generator.

The generated files live in `public/fonts/noto-sans-tc-*.{hash}.woff2` and are
served with a one-year immutable cache header. `app/fonts.css` holds their
`@font-face` rules with `font-display: swap` and the `[data-core-font=...]` stack
overrides; `font-manifest.ts` exposes the hashed URLs, per-face unicode
ranges, route inventories and payload sizes to the preload component and tests.
Subsetting trims glyph names, non-Latin name records, vertical metrics/features
(`vhea`, `vmtx`, `vert`, `vrt2`, `vhal`, `vpal`) and hinting, which are unused by
horizontal web text and cost about a kilobyte per file.

Per-route cold-load font payload (`latin` + the route file, two requests):

| Route | Route file | Payload |
|---|---:|---:|
| `/zh` | ~138 KiB | ~157 KiB |
| `/zh/membership` | ~109 KiB | ~127 KiB |
| `/zh/events` | ~81 KiB | ~100 KiB |
| `/zh/programmes` | ~63 KiB | ~81 KiB |
| `/zh/partners` | ~52 KiB | ~70 KiB |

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
