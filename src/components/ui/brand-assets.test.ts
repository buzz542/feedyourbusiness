import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { walk } from "../../../compliance/lib/finding";
import { ICON_PATH } from "./brand";

/**
 * The brand files (docs/DESIGN-V2.md 3.1, P1): one drawn icon, kept as SVG, with the favicon set,
 * app icon and link preview made from it by scripts/brand/render-brand.mjs. The pixel check at 16
 * and 512 px in both themes is tests/e2e/brand.spec.ts (a real browser, localhost only).
 */

const png = (file: string) => {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString("latin1"), file).toBe("PNG");
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
};

describe("the icon files", () => {
  it("keeps the icon as one SVG path, the same one the components draw", () => {
    const svg = readFileSync("public/brand/fyb-icon.svg", "utf8");
    expect(svg).toContain(`d="${ICON_PATH}"`);
    expect(svg).toContain('viewBox="0 0 32 32"');
    // Mask-friendly: one opaque shape on nothing, so a CSS mask can paint it in any text color.
    expect(svg).not.toMatch(/<rect|gradient|filter|opacity|<image/i);
    expect(svg.match(/<path/g)).toHaveLength(1);
  });

  it("serves an SVG favicon that turns light on a dark browser", () => {
    const svg = readFileSync("src/app/icon.svg", "utf8");
    expect(svg).toContain(`d="${ICON_PATH}"`);
    expect(svg).toMatch(/@media\s*\(prefers-color-scheme:\s*dark\)/);
  });

  it("has a favicon.ico with 16, 32 and 48 px images", () => {
    const ico = readFileSync("src/app/favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256).sort(
      (a, b) => a - b,
    );
    expect(sizes).toEqual([16, 32, 48]);
  });

  it("has an app icon, an Apple touch icon and a link preview at the sizes platforms ask for", () => {
    expect(png("src/app/icon.png")).toEqual({ width: 512, height: 512 });
    expect(png("src/app/apple-icon.png")).toEqual({ width: 180, height: 180 });
    expect(png("src/app/opengraph-image.png")).toEqual({ width: 1200, height: 630 });
  });

  it("leaves no raster logo in public/brand and none in use in the code", () => {
    expect(readdirSync("public/brand").filter((f) => !f.endsWith(".svg"))).toEqual([]);
    const users = [...walk("src"), ...walk("emails")]
      .filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /\/brand\/[^"')]+\.(png|jpe?g|webp)/.test(readFileSync(f, "utf8")));
    expect(users).toEqual([]);
  });
});
