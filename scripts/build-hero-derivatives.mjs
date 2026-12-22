import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import sharp from "sharp";

// Precomputed homepage hero derivatives. The two source photographs are fixed public
// editorial files (components/home/hero.tsx); every responsive candidate is encoded here
// so the first paint never waits on a request-time transform. The WebP recipe reproduces
// the files that were already committed; the AVIF candidates serve modern browsers and
// the 768w candidates cover the 412px @ 1.75 DPR Lighthouse mobile slot.
const SOURCES = [
  {
    src: "public/images/history/2026-hong-kong-ict-awards-09-startup-group-038.jpg",
    sha256: "92a556b7f414baf9cc1537f87154cc9a7f4fd2406bed65157b8a923cd2f6d4e4",
    widths: [480, 768, 960, 1600],
  },
  {
    src: "public/images/history/2026-tech-to-connect-forum-ict-moderator-640.jpg",
    sha256: "ff4a77eccbedba5fc77fee29dc65fb27b64df16bbd8fdf031533eab4715bcaea",
    widths: [480, 768, 960, 1400],
  },
];

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

for (const source of SOURCES) {
  const input = readFileSync(source.src);
  assert.equal(sha256(input), source.sha256, `${source.src} changed; review the new photograph before re-encoding`);
  for (const width of source.widths) {
    const stem = source.src.replace(/\.jpg$/, `-${width}`);
    const webp = await sharp(input).resize({width}).webp({quality: 75, effort: 4}).toBuffer();
    writeFileSync(`${stem}.webp`, webp);
    const avif = await sharp(input).resize({width}).avif({quality: 55, effort: 4}).toBuffer();
    writeFileSync(`${stem}.avif`, avif);
    console.log(JSON.stringify({
      width,
      webp: {bytes: webp.length, sha256: sha256(webp)},
      avif: {bytes: avif.length, sha256: sha256(avif)},
    }));
  }
}
