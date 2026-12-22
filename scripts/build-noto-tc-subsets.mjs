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
    "--glyph-names",
    "--symbol-cmap",
    "--legacy-cmap",
    "--notdef-glyph",
    "--notdef-outline",
    "--recommended-glyphs",
  ], {stdio: "inherit", env: process.env});
  if (result.status !== 0) process.exit(result.status ?? 1);
  const contents = readFileSync(output);
  const hash = createHash("sha256").update(contents).digest("hex").slice(0, 8);
  const filename = `noto-sans-tc-${name}.${hash}.woff2`;
  writeFileSync(join(publicDirectory, filename), contents);
  return {url: `/fonts/${filename}`, range: unicodeRange(codePoints), bytes: contents.length};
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
const coreSource = parseRanges(readFileSync(resolve(root, "config/noto-tc-core-codepoints.txt"), "utf8"));
const core = new Set([...inventory].filter((codePoint) => coreSource.has(codePoint) && isCjk(codePoint) && !sharedCjk.has(codePoint)));
const extended = new Set([...inventory].filter((codePoint) => !latin.has(codePoint) && !core.has(codePoint)));

if (latin.size + core.size + extended.size !== inventory.size) {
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
const faces = {
  latin: subset("latin", latin),
  core: subset("core", core),
  extended: subset("extended", extended),
};

const fontCss = Object.values(faces).map((face) => [
  "@font-face {",
  '  font-family: "Noto Sans TC";',
  "  font-style: normal;",
  "  font-weight: 100 900;",
  "  font-display: swap;",
  `  src: url("${face.url}") format("woff2");`,
  `  unicode-range: ${face.range};`,
  "}",
].join("\n")).join("\n\n");
writeFileSync(resolve(root, "app/fonts.css"), `${fontCss}\n`);

const manifestModule = [
  "export const FONT_FILES = {",
  `  latin: "${faces.latin.url}",`,
  `  core: "${faces.core.url}",`,
  `  extended: "${faces.extended.url}",`,
  "} as const;",
  "",
  `export const LATIN_UNICODE_RANGE = "${unicodeRange(latin)}";`,
  `export const CORE_UNICODE_RANGE = "${unicodeRange(core)}";`,
  `export const EXTENDED_UNICODE_RANGE = "${unicodeRange(extended)}";`,
  "",
].join("\n");
writeFileSync(join(manifestDirectory, "font-manifest.ts"), manifestModule);

console.log(JSON.stringify({inventory: inventory.size, latin: latin.size, core: core.size, extended: extended.size, files: Object.fromEntries(Object.entries(faces).map(([name, face]) => [name, face.url]))}));
