import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";

const root = process.cwd();
const source = resolve(process.argv[2] ?? ".tmp/font-build/NotoSansTC-VF.ttf");
const python = process.env.PYTHON ?? "python";
const tempDirectory = resolve(root, ".tmp/font-subsets");
const publicDirectory = resolve(root, "public/fonts");
const manifestDirectory = resolve(root, "app/[locale]/fonts");

// The five primary Chinese routes whose rendered text the route-scoped core shards cover.
// Order is fixed: it drives the manifest, route signatures and deterministic tie-breaks.
const ROUTES = [
  {id: "zh", token: "home"},
  {id: "zh/membership", token: "membership"},
  {id: "zh/events", token: "events"},
  {id: "zh/programmes", token: "programmes"},
  {id: "zh/partners", token: "partners"},
];
const ALL_ROUTES_KEY = ROUTES.map((route) => route.id).join("|");
// One HTTP/1.1 connection wave: a browser opens six connections per origin, so a route whose
// core shards fit in six downloads the whole font set in parallel on a cold load.
const MAX_SHARDS_PER_ROUTE = 6;

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

function addCharacters(target, content) {
  for (const character of content) {
    const codePoint = character.codePointAt(0);
    if (codePoint >= 0x20) target.add(codePoint);
  }
}

function parseRanges(value) {
  const codePoints = new Set();
  for (const token of value.replace(/\s+/g, "").split(",").filter(Boolean)) {
    const [start, end] = token.replace(/^U\+/i, "").split("-").map((part) => Number.parseInt(part, 16));
    for (let codePoint = start; codePoint <= (end ?? start); codePoint += 1) codePoints.add(codePoint);
  }
  return codePoints;
}

function isCjk(codePoint) {
  return (codePoint >= 0x2e80 && codePoint <= 0x2fff)
    || (codePoint >= 0x3000 && codePoint <= 0x30ff)
    || (codePoint >= 0x3100 && codePoint <= 0x312f)
    || (codePoint >= 0x31a0 && codePoint <= 0x31bf)
    || (codePoint >= 0x3400 && codePoint <= 0x4dff)
    || (codePoint >= 0x4e00 && codePoint <= 0x9fff)
    || (codePoint >= 0xf900 && codePoint <= 0xfaff)
    || (codePoint >= 0xfe10 && codePoint <= 0xfe6f)
    || (codePoint >= 0xff00 && codePoint <= 0xffef);
}

function unicodeRange(codePoints) {
  const sorted = [...codePoints].sort((left, right) => left - right);
  const ranges = [];
  let start = sorted[0];
  let previous = start;
  const format = (value) => `U+${value.toString(16).toUpperCase().padStart(4, "0")}`;
  for (const codePoint of sorted.slice(1)) {
    if (codePoint === previous + 1) {
      previous = codePoint;
      continue;
    }
    ranges.push(start === previous ? format(start) : `${format(start)}-${previous.toString(16).toUpperCase().padStart(4, "0")}`);
    start = codePoint;
    previous = codePoint;
  }
  ranges.push(start === previous ? format(start) : `${format(start)}-${previous.toString(16).toUpperCase().padStart(4, "0")}`);
  return ranges.join(",");
}

function subset(name, codePoints) {
  const input = join(tempDirectory, `${name}.txt`);
  const output = join(tempDirectory, `${name}.woff2`);
  writeFileSync(input, `${[...codePoints].sort((left, right) => left - right).map((codePoint) => `U+${codePoint.toString(16).toUpperCase()}`).join(",")}\n`);
  const result = spawnSync(python, [
    "-m", "fontTools.subset", source,
    `--unicodes-file=${input}`,
    "--flavor=woff2",
    `--output-file=${output}`,
    "--no-hinting",
    "--symbol-cmap",
    "--legacy-cmap",
    "--notdef-glyph",
    "--notdef-outline",
    "--recommended-glyphs",
    // Horizontal web text never uses vertical metrics or alternates, glyph names, or
    // non-Latin name records; dropping them removes roughly a kilobyte from every shard.
    "--name-IDs=1,2,4,6",
    "--name-languages=0x409",
    "--drop-tables+=vhea,vmtx,VORG",
    "--layout-features-=vert,vrt2,vhal,vpal",
  ], {stdio: "inherit", env: process.env});
  if (result.status !== 0) process.exit(result.status ?? 1);
  const contents = readFileSync(output);
  const hash = createHash("sha256").update(contents).digest("hex").slice(0, 8);
  const filename = `noto-sans-tc-${name}.${hash}.woff2`;
  writeFileSync(join(publicDirectory, filename), contents);
  return {url: `/fonts/${filename}`, range: unicodeRange(codePoints), bytes: contents.length};
}

// Every codepoint first lands in the shard named by the exact set of routes that render it.
// Small shared shards are then folded into the smallest existing superset shard (or the
// all-routes shard) until each route needs at most MAX_SHARDS_PER_ROUTE files. The fold keeps
// unicode ranges disjoint: a route that downloaded the superset already receives the folded
// glyphs without opening another connection.
function buildCoreShards(routeSets) {
  const union = new Set();
  for (const codePoints of routeSets.values()) for (const codePoint of codePoints) union.add(codePoint);
  const patterns = new Map();
  for (const codePoint of union) {
    const key = ROUTES.filter((route) => routeSets.get(route.id).has(codePoint)).map((route) => route.id).join("|");
    if (!patterns.has(key)) patterns.set(key, new Set());
    patterns.get(key).add(codePoint);
  }
  const shardCounts = () => ROUTES.map((route) => [...patterns.keys()].filter((key) => key.split("|").includes(route.id)).length);
  while (Math.max(...shardCounts()) > MAX_SHARDS_PER_ROUTE) {
    const counts = shardCounts();
    const overLimit = new Set(ROUTES.filter((_, index) => counts[index] > MAX_SHARDS_PER_ROUTE).map((route) => route.id));
    const candidates = [...patterns.entries()]
      .filter(([key]) => key.split("|").length < ROUTES.length && key.split("|").some((id) => overLimit.has(id)))
      .sort(([leftKey, left], [rightKey, right]) => left.size - right.size || leftKey.localeCompare(rightKey));
    const [fromKey, codePoints] = candidates[0];
    const fromParts = fromKey.split("|");
    let targetKey = ALL_ROUTES_KEY;
    for (const key of patterns.keys()) {
      if (key === fromKey) continue;
      const parts = key.split("|");
      if (parts.length <= fromParts.length) continue;
      if (fromParts.every((id) => parts.includes(id)) && parts.length < targetKey.split("|").length) targetKey = key;
    }
    if (!patterns.has(targetKey)) patterns.set(targetKey, new Set());
    for (const codePoint of codePoints) patterns.get(targetKey).add(codePoint);
    patterns.delete(fromKey);
  }
  const tokenById = new Map(ROUTES.map((route) => [route.id, route.token]));
  return [...patterns.entries()]
    .map(([key, codePoints]) => {
      const routes = key.split("|");
      return {
        id: key === ALL_ROUTES_KEY ? "shared" : routes.map((id) => tokenById.get(id)).join("-"),
        routes,
        codePoints,
      };
    })
    .sort((left, right) => right.routes.length - left.routes.length || left.id.localeCompare(right.id));
}

const inventory = new Set();
addCharacters(inventory, readFileSync(resolve(root, "messages/en.json"), "utf8"));
addCharacters(inventory, readFileSync(resolve(root, "messages/zh-HK.json"), "utf8"));
for (const file of walk(resolve(root, "content")).filter((path) => /\.(json|html|ts|md|txt)$/.test(path))) {
  addCharacters(inventory, readFileSync(file, "utf8"));
}
for (let codePoint = 0x20; codePoint <= 0x7e; codePoint += 1) inventory.add(codePoint);
for (const character of "↗⌕→←↑↓") inventory.add(character.codePointAt(0));

const sharedCjk = new Set([..."中文香港無線科技商會"].map((character) => character.codePointAt(0)));
const latin = new Set([...inventory].filter((codePoint) => !isCjk(codePoint)));
for (const codePoint of sharedCjk) latin.add(codePoint);

const routeConfig = JSON.parse(readFileSync(resolve(root, "config/noto-tc-route-codepoints.json"), "utf8"));
const routeIds = ROUTES.map((route) => route.id);
if (JSON.stringify(Object.keys(routeConfig).sort()) !== JSON.stringify([...routeIds].sort())) {
  throw new Error(`config/noto-tc-route-codepoints.json must list exactly: ${routeIds.join(", ")}`);
}
const routeSets = new Map();
for (const route of ROUTES) {
  const codePoints = parseRanges(routeConfig[route.id]);
  const unknown = [...codePoints].filter((codePoint) => !inventory.has(codePoint) && !latin.has(codePoint));
  if (unknown.length > 0) {
    throw new Error(`${route.id} lists characters outside the message/content inventory: ${unknown.map((cp) => `U+${cp.toString(16).toUpperCase()}`).join(", ")}`);
  }
  routeSets.set(route.id, new Set([...codePoints].filter((codePoint) => isCjk(codePoint) && !latin.has(codePoint))));
}

const coreUnion = new Set();
for (const codePoints of routeSets.values()) for (const codePoint of codePoints) coreUnion.add(codePoint);
const extended = new Set([...inventory].filter((codePoint) => !latin.has(codePoint) && !coreUnion.has(codePoint)));
if (latin.size + coreUnion.size + extended.size !== inventory.size) {
  throw new Error("Font subset partitions overlap or omit an inventory code point");
}

mkdirSync(tempDirectory, {recursive: true});
mkdirSync(publicDirectory, {recursive: true});
mkdirSync(manifestDirectory, {recursive: true});
for (const directory of [publicDirectory, manifestDirectory]) {
  for (const entry of readdirSync(directory)) {
    if (entry.endsWith(".woff2")) unlinkSync(join(directory, entry));
  }
}

const latinFace = subset("latin", latin);
const extendedFace = subset("extended", extended);
const shards = buildCoreShards(routeSets).map((shard) => ({
  ...shard,
  ...subset(`core-${shard.id}`, shard.codePoints),
}));
const capitalize = (value) => `${value[0].toUpperCase()}${value.slice(1)}`;
const routeFonts = ROUTES.map((route) => ({
  route: route.id,
  family: `Noto Sans TC ${capitalize(route.token)}`,
  ...subset(`route-${route.token}`, routeSets.get(route.id)),
}));
const sharedShard = shards.find((shard) => shard.id === "shared");
if (!sharedShard) throw new Error("The all-routes core shard is required for the shared preload");

const faceEntries = [
  {name: "latin", ...latinFace},
  {name: "extended", ...extendedFace},
  ...shards.map((shard) => ({name: `core-${shard.id}`, url: shard.url, range: shard.range})),
];
const fontFaceCss = (family, url, range) => [
  "@font-face {",
  `  font-family: "${family}";`,
  "  font-style: normal;",
  "  font-weight: 100 900;",
  "  font-display: swap;",
  `  src: url("${url}") format("woff2");`,
  `  unicode-range: ${range};`,
  "}",
].join("\n");
const fontCss = faceEntries.map((face) => fontFaceCss("Noto Sans TC", face.url, face.range)).join("\n\n");
// One request per primary route: the route's marker switches the zh stacks to a family
// that holds every rendered glyph of that route, so the shards are only a fallback there.
const routeFontCss = routeFonts.map((font) => fontFaceCss(font.family, font.url, font.range)).join("\n\n");
const zhFallbackStack = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
const routeOverrideCss = routeFonts.map((font) => [
  `html[lang="zh-HK"]:has([data-core-font="${font.route}"]) {`,
  `  --font-sans: "${font.family}", ${zhFallbackStack};`,
  `  --font-serif: "${font.family}", ${zhFallbackStack};`,
  `  --font-display-zh: "${font.family}", ${zhFallbackStack};`,
  "}",
].join("\n")).join("\n\n");
writeFileSync(resolve(root, "app/fonts.css"), `${fontCss}\n\n${routeFontCss}\n\n${routeOverrideCss}\n`);

const manifestModule = [
  "// Generated by scripts/build-noto-tc-subsets.mjs. Do not edit by hand.",
  "export type CoreShard = Readonly<{",
  "  id: string;",
  "  url: string;",
  "  bytes: number;",
  "  routes: readonly string[];",
  "  unicodeRange: string;",
  "}>;",
  "",
  "export type RouteFont = Readonly<{",
  "  route: string;",
  "  family: string;",
  "  url: string;",
  "  bytes: number;",
  "  unicodeRange: string;",
  "}>;",
  "",
  `export const PRIMARY_ZH_ROUTES = [${ROUTES.map((route) => `"${route.id}"`).join(", ")}] as const;`,
  "",
  "export const FONT_FILES = {",
  `  latin: "${latinFace.url}",`,
  `  extended: "${extendedFace.url}",`,
  "} as const;",
  "",
  `export const CORE_SHARED_FONT = "${sharedShard.url}";`,
  "",
  "export const CORE_SHARDS: readonly CoreShard[] = [",
  ...shards.map((shard) => `  {id: "${shard.id}", url: "${shard.url}", bytes: ${shard.bytes}, routes: [${shard.routes.map((route) => `"${route}"`).join(", ")}], unicodeRange: "${shard.range}"},`),
  "];",
  "",
  "export const ROUTE_FONTS: readonly RouteFont[] = [",
  ...routeFonts.map((font) => `  {route: "${font.route}", family: "${font.family}", url: "${font.url}", bytes: ${font.bytes}, unicodeRange: "${font.range}"},`),
  "];",
  "",
  `export const LATIN_UNICODE_RANGE = "${latinFace.range}";`,
  `export const EXTENDED_UNICODE_RANGE = "${extendedFace.range}";`,
  "",
].join("\n");
writeFileSync(join(manifestDirectory, "font-manifest.ts"), manifestModule);

const routePayloads = {};
for (const font of routeFonts) {
  routePayloads[font.route] = {files: 2, bytes: latinFace.bytes + font.bytes};
}
console.log(JSON.stringify({
  inventory: inventory.size,
  latin: latin.size,
  core: coreUnion.size,
  extended: extended.size,
  shards: shards.map((shard) => ({id: shard.id, routes: shard.routes, chars: shard.codePoints.size, bytes: shard.bytes, url: shard.url})),
  routeFonts: routeFonts.map((font) => ({route: font.route, family: font.family, chars: routeSets.get(font.route).size, bytes: font.bytes, url: font.url})),
  routePayloads,
}));
