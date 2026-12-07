import { readFileSync } from "node:fs";
import { expect, test } from "./support/test";

/**
 * The icon in a real browser (docs/DESIGN-V2.md 3.1, round two): drawn at 16 and 512 px in the
 * site's light colors and the app's dark ones, a column and a row through the reply must each cross
 * two separate shapes (the post, then the reply), so the gap between them survives favicon size.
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
          // A column and a row through the middle of the reply (24 of 32 units).
          const at = Math.floor((24 / 32) * size);
          const lum = (hex: string) => parseInt(hex.slice(1, 3), 16);
          const mid = (lum(ink) + lum(paper)) / 2;
          const runs = (line: Uint8ClampedArray) => {
            const isInk = (i: number) =>
              lum(ink) > lum(paper) ? line[i * 4]! > mid : line[i * 4]! < mid;
            let count = 0;
            for (let i = 0; i < size; i++) if (isInk(i) && (i === 0 || !isInk(i - 1))) count++;
            return count;
          };
          return [
            runs(ctx.getImageData(at, 0, 1, size).data),
            runs(ctx.getImageData(0, at, size, 1).data),
          ];
        },
        { d, size, ink: theme.ink, paper: theme.paper },
      );
      expect(runs).toEqual([2, 2]);
    });
