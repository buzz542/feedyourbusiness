import { readFileSync } from "node:fs";
import { expect, test } from "./support/test";

/**
 * The icon in a real browser (docs/DESIGN-V2.md 3.1, P1): drawn at 16 and 512 px in the site's
 * light colors and the app's dark ones, a column through the bars must cross three separate
 * shapes (bar, bubble, bar), so it still reads as a stream with one conversation at favicon size.
 * The page is built in the test: no server route and no network.
 */

const d = /\sd="([^"]+)"/.exec(readFileSync("public/brand/fyb-icon.svg", "utf8"))![1]!;

const THEMES = [
  { name: "light", ink: "#101010", paper: "#ffffff" },
  { name: "dark", ink: "#f5f5f5", paper: "#0b0b0c" },
] as const;

for (const theme of THEMES)
  for (const size of [16, 512])
    test(`the icon reads at ${size} px on the ${theme.name} theme`, async ({ page }) => {
      await page.setContent("<!doctype html><title>icon</title>");
      const runs = await page.evaluate(
        async ({ d, size, ink, paper }) => {
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}"><path fill="${ink}" d="${d}"/></svg>`;
          const img = new Image();
          img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = paper;
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          // A column a third of the way into the bars (x = 6 of 32 units).
          const x = Math.floor((6 / 32) * size);
          const column = ctx.getImageData(x, 0, 1, size).data;
          const lum = (hex: string) => parseInt(hex.slice(1, 3), 16);
          const mid = (lum(ink) + lum(paper)) / 2;
          const isInk = (i: number) =>
            lum(ink) > lum(paper) ? column[i * 4]! > mid : column[i * 4]! < mid;
          let count = 0;
          for (let y = 0; y < size; y++) if (isInk(y) && (y === 0 || !isInk(y - 1))) count++;
          return count;
        },
        { d, size, ink: theme.ink, paper: theme.paper },
      );
      expect(runs).toBe(3);
    });
