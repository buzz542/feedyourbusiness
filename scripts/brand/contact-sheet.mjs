/**
 * The icon contact sheet (docs/DESIGN-V2.md 3.1): every concept SVG in a folder at 16, 32, 64 and
 * 512 px on white and on near-black, its 16 px raster blown up four times, and in a browser tab.
 *
 *   node scripts/brand/contact-sheet.mjs docs/design/v2/icon-concepts docs/design/v2/icon-concepts/contact-sheet.png [prefix...]
 *
 * Local files only: the page is built here and opened from disk in the Playwright Chromium.
 */
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
const [dir, outPng, ...only] = process.argv.slice(2);
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".svg"))
  .filter((f) => !only.length || only.some((o) => f.startsWith(o)))
  .sort();
const themes = [
  { name: "light", ink: "#101010", paper: "#ffffff" },
  { name: "dark", ink: "#f5f5f5", paper: "#0b0b0c" },
];
const svg = (d, ink, s) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${s}" height="${s}"><path fill="${ink}" d="${d}"/></svg>`;
const rows = files.map((f) => {
  const src = readFileSync(path.join(dir, f), "utf8");
  const d = /\sd="([^"]+)"/.exec(src)[1];
  const title = /<title>([^<]+)/.exec(src)?.[1] ?? f;
  const cells = themes.map((t) => {
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg(d, t.ink, 16))}`;
    return `<div class="t" style="background:${t.paper};color:${t.ink}">
      <div class="sm">${[16, 32, 64].map((s) => `<figure>${svg(d, t.ink, s)}<figcaption>${s}</figcaption></figure>`).join("")}
      <figure><canvas data-src="${uri}" data-bg="${t.paper}" width="16" height="16" style="width:64px;height:64px;image-rendering:pixelated"></canvas><figcaption>16 raster x4</figcaption></figure>
      <figure class="tab" style="background:${t.name === "light" ? "#dee1e6" : "#35363a"}"><span>${svg(d, t.ink, 16)}</span><b style="color:${t.ink}">FeedYourBusiness</b></figure></div>
      <figure>${svg(d, t.ink, 512)}<figcaption>512</figcaption></figure></div>`;
  });
  return `<section><h2>${f.replace(".svg", "")}: ${title}</h2><div class="row">${cells.join("")}</div></section>`;
});
const html = `<!doctype html><html><head><style>
body{margin:0;background:#c9c9c9;font:14px system-ui;padding:16px}
section{margin-bottom:16px}h2{margin:0 0 6px;font-size:18px}
.row{display:flex;gap:12px}.t{display:flex;align-items:flex-end;gap:20px;padding:20px}
.sm{display:flex;flex-direction:column;gap:14px;align-items:flex-start}
figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:4px}figcaption{font-size:11px;opacity:.7}
.tab{flex-direction:row;padding:6px 10px;border-radius:8px 8px 0 0;gap:8px}.tab b{font-weight:400;font-size:12px}.tab span{display:flex}
</style></head><body>${rows.join("")}<script>
for (const c of document.querySelectorAll("canvas")) { const i = new Image(); i.onload = () => { const x = c.getContext("2d"); x.fillStyle = c.dataset.bg; x.fillRect(0,0,16,16); x.drawImage(i,0,0,16,16); }; i.src = c.dataset.src; }
</script></body></html>`;
const file = path.resolve(outPng.replace(/\.png$/, ".html"));
writeFileSync(file, html);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1500, height: 800 }, deviceScaleFactor: 1 });
await p.goto(pathToFileURL(file).href);
await p.waitForTimeout(300);
await p.screenshot({ path: outPng, fullPage: true });
await b.close();
unlinkSync(file);
console.log("ok", files.length);
