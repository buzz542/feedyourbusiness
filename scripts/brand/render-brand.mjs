/**
 * Makes every brand file from the one source icon, public/brand/fyb-icon.svg (docs/DESIGN-V2.md 3.1):
 *
 *   src/components/ui/brand-icon.ts  the path BrandMark and Wordmark draw (generated, do not edit)
 *   src/app/icon.svg          the SVG favicon, dark in light browsers and light in dark ones
 *   src/app/favicon.ico       16, 32 and 48 px, the icon light on a near-black tile
 *   src/app/icon.png          512 px app icon (also the logo search engines are given)
 *   src/app/apple-icon.png    180 px, full bleed (iOS rounds the corners itself)
 *   src/app/opengraph-image.png  1200 by 630 link preview
 *
 * Run by hand after changing public/brand/fyb-icon.svg: `node scripts/brand/render-brand.mjs`.
 * To switch to another concept, pass its file and it becomes the source first:
 * `node scripts/brand/render-brand.mjs docs/design/v2/icon-concepts/01-pulled.svg`.
 * The concept must be one flat path on a 32-unit grid (src/components/ui/brand-assets.test.ts).
 * It drives the Playwright Chromium already installed for the localhost E2E, on pages it builds
 * itself from local files: no network, no third-party site. The fonts are the self-hosted ones.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "../..");
const source = path.join(root, "public/brand/fyb-icon.svg");
const concept = process.argv[2];
const icon = readFileSync(concept ? path.resolve(concept) : source, "utf8");
const paths = [...icon.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)];
if (paths.length !== 1 || !/viewBox="0 0 32 32"/.test(icon))
  throw new Error("the icon must be one path on a 32 by 32 viewBox");
const d = paths[0][1];
if (!/^[MmLlHhVvAaCcSsQqTtZz0-9 .,-]+$/.test(d))
  throw new Error("unexpected characters in the path");
const title = /<title>([^<]*)<\/title>/.exec(icon)?.[1] ?? "FeedYourBusiness";
/** The title as SVG text (escaped) and as a line inside a TS block comment (no comment end). */
const xmlTitle = title
  .replace(/&(?!amp;|lt;|gt;|quot;)/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");
const commentTitle = title.replace(/\*\//g, "* /").replace(/[\r\n]+/g, " ");
const concepts = path.join(root, "docs/design/v2/icon-concepts");

const INK = "#101010";
const PAPER = "#ffffff";
const LIGHT = "#f5f5f5";
const HIGHLIGHT = "#f3dd6d";

const geist = pathToFileURL(
  path.join(root, "node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2"),
).href;
const fraunces = pathToFileURL(
  path.join(
    root,
    "node_modules/@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2",
  ),
).href;

/** The icon on a tile: `inset` is the share of the tile around the mark on each side. */
const tile = (size, { radius = 0, inset = 0.16 } = {}) => {
  const pad = size * inset;
  const mark = size - pad * 2;
  return `<div style="width:${size}px;height:${size}px;background:${INK};border-radius:${radius}px;display:flex;align-items:center;justify-content:center">
    <svg viewBox="0 0 32 32" width="${mark}" height="${mark}"><path fill="${LIGHT}" d="${d}"/></svg></div>`;
};

const og = `<div style="width:1200px;height:630px;background:${PAPER};color:${INK};box-sizing:border-box;padding:80px 88px;display:flex;flex-direction:column;justify-content:space-between;font-family:Geist">
  <div style="display:flex;align-items:center;gap:18px">
    <svg viewBox="0 0 32 32" width="64" height="64"><path fill="${INK}" d="${d}"/></svg>
    <span style="font-size:40px;font-weight:600;letter-spacing:-0.01em">FeedYourBusiness</span>
  </div>
  <div style="display:flex;flex-direction:column;gap:28px">
    <p style="margin:0;font-weight:600;font-size:104px;line-height:1;letter-spacing:-0.045em">Get found.<br>Find them.</p>
    <p style="margin:0;font-size:30px;line-height:1.3;color:#4a4a50;max-width:900px">See which brands AI assistants name when your buyers ask, and find the people asking for what you built.</p>
  </div>
  <p style="margin:0;font-size:28px;color:#66666c">feedyourbusiness.app</p>
</div>`;

const page = (body) => `<!doctype html><html><head><style>
  @font-face{font-family:Geist;src:url(${geist}) format("woff2");font-weight:100 900}
  @font-face{font-family:Fraunces;src:url(${fraunces}) format("woff2");font-weight:100 900}
  html,body{margin:0;background:transparent}
</style></head><body>${body}</body></html>`;

/** An .ico holding PNG images (supported by every current browser). */
function ico(pngs) {
  const header = Buffer.alloc(6 + pngs.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header[e] = size >= 256 ? 0 : size;
    header[e + 1] = size >= 256 ? 0 : size;
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

/** Every raster is rendered before anything is written, so a browser failure changes nothing. */
const rasters = {};
const dir = mkdtempSync(path.join(tmpdir(), "fyb-brand-"));
const browser = await chromium.launch();
try {
  const shoot = async (html, width, height, transparent = false) => {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const file = path.join(dir, `p-${width}x${height}.html`);
    writeFileSync(file, page(html));
    await p.goto(pathToFileURL(file).href);
    await p.evaluate(() => document.fonts.ready);
    const data = await p.screenshot({ omitBackground: transparent });
    await p.close();
    return data;
  };
  const favicons = [];
  for (const size of [16, 32, 48]) {
    // Small tiles keep less margin, so the gap between post and reply stays open at 16 px.
    const data = await shoot(tile(size, { radius: size * 0.22, inset: 0.1 }), size, size, true);
    favicons.push({ size, data });
  }
  rasters["src/app/favicon.ico"] = ico(favicons);
  rasters["src/app/icon.png"] = await shoot(tile(512), 512, 512);
  rasters["src/app/apple-icon.png"] = await shoot(tile(180), 180, 180);
  rasters["src/app/opengraph-image.png"] = await shoot(og, 1200, 630);
} finally {
  await browser.close();
}
// Rasters first, the text files last: the generated module records each raster's hash, so a
// raster left over from another icon fails brand-assets.test.ts.
for (const [file, data] of Object.entries(rasters)) writeFileSync(path.join(root, file), data);
const sha = (data) => createHash("sha256").update(data).digest("hex");
writeFileSync(
  source,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><title>${xmlTitle}</title><path fill="#101010" d="${d}"/></svg>\n`,
);
writeFileSync(
  path.join(root, "src/app/icon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><style>path{fill:#101010}@media (prefers-color-scheme: dark){path{fill:#f5f5f5}}</style><path d="${d}"/></svg>\n`,
);
writeFileSync(
  path.join(root, "src/components/ui/brand-icon.ts"),
  `/**
 * Generated by scripts/brand/render-brand.mjs from public/brand/fyb-icon.svg. Do not edit: change
 * the SVG (or pass another concept from docs/design/v2/icon-concepts/) and run the script.
 */

/** ${commentTitle}: one flat path on a 32-unit grid. */
export const ICON_PATH =
  "${d}";

/** SHA-256 of each raster made with this path (brand-assets.test.ts fails on a stale one). */
export const ICON_RASTERS: Record<string, string> = {
${Object.entries(rasters)
  .map(([file, data]) => `  "${file}": "${sha(data)}",`)
  .join("\n")}
};
`,
);
// The concept that is now the icon is marked chosen, every other one cut.
for (const f of readdirSync(concepts).filter((f) => f.endsWith(".svg"))) {
  const file = path.join(concepts, f);
  const svg = readFileSync(file, "utf8");
  const mine = /\sd="([^"]+)"/.exec(svg)?.[1] === d;
  writeFileSync(
    file,
    svg.replace(/data-choice="(chosen|cut)"/, `data-choice="${mine ? "chosen" : "cut"}"`),
  );
}
console.log("brand files written");
