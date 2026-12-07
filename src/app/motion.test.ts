import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buttonClass } from "@/components/ui/button";

/**
 * Motion and touch (docs/DESIGN-V2.md 3.2, 5): reduced motion removes transitions, animations and
 * smooth scrolling; a loading indicator appears only after a short wait (150 to 300 ms) so a fast
 * load never flashes one; controls are at least 44 px tall on phones.
 */
const css = readFileSync("src/app/globals.css", "utf8");

describe("motion", () => {
  it("removes transitions, animations and smooth scrolling under reduced motion", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/scroll-behavior:\s*auto\s*!important/);
  });

  it("delays the loading indicator by 150 to 300 ms", () => {
    const rule = /\.reveal-after-wait\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const delay = Number(/animation:[^;]*?\s(\d+)ms\s+both/.exec(rule)?.[1]);
    expect(delay).toBeGreaterThanOrEqual(150);
    expect(delay).toBeLessThanOrEqual(300);
    expect(readFileSync("src/components/ui/skeleton.tsx", "utf8")).toContain("reveal-after-wait");
  });

  it("animates only opacity and transform", () => {
    for (const m of css.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?)\n\}/g))
      for (const prop of m[1]!.matchAll(/([a-z-]+)\s*:/g))
        expect(["opacity", "transform"]).toContain(prop[1]);
  });
});

describe("touch targets", () => {
  it("makes every button at least 44 px tall on phones", () => {
    for (const v of ["primary", "secondary", "quiet"] as const)
      expect(buttonClass(v)).toMatch(/(^|\s)min-h-11(\s|$)/);
  });

  it("gives the card toggles the same 44 px on phones", () => {
    expect(readFileSync("src/components/app/post-actions.tsx", "utf8")).toMatch(
      /const TOGGLE =\s*\n?\s*"[^"]*\bmin-h-11\b/,
    );
  });
});
