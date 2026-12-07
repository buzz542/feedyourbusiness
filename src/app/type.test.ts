import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { walk } from "../../compliance/lib/finding";

/**
 * The type pair (docs/DESIGN-V2.md 3.2): Geist for the product and every line of UI, and Fraunces,
 * an open-licensed serif, for the public site's headings only. Both are self-hosted files; no font
 * host is ever asked (compliance:hosts also refuses next/font/google and remote stylesheets).
 */
const css = readFileSync("src/app/globals.css", "utf8");
const layout = readFileSync("src/app/layout.tsx", "utf8");

describe("type", () => {
  it("loads both faces from files in the repo, never from a font host", () => {
    expect(layout).toContain('from "next/font/local"');
    expect(layout).toContain("./fonts/fraunces-latin-opsz.woff2");
    expect(layout).toContain('from "geist/font/sans"');
    expect(layout).not.toMatch(/https?:\/\//);
    expect(readFileSync("src/app/fonts/FRAUNCES-OFL.txt", "utf8")).toContain(
      "SIL Open Font License",
    );
  });

  it("gives the display face to public headings only, in the base layer so utilities win", () => {
    const base = css.slice(css.indexOf("@layer base"));
    expect(base).toMatch(/\[data-site\]\s*:is\(h1,\s*h2\)\s*\{[^}]*var\(--font-display\)/);
    expect(css).not.toMatch(/^\s*h1,\s*h2,\s*h3\s*\{[^}]*font-display/m);
  });

  it.each([
    ["src/app/(marketing)/layout.tsx", true],
    ["src/app/(home)/layout.tsx", true],
    ["src/components/app/app-frame.tsx", false],
  ])("%s marks the public site: %s", (file, site) => {
    expect(readFileSync(file, "utf8").includes("data-site")).toBe(site);
  });

  it("leaves no public heading on the UI face, which would override the display face", () => {
    const pages = [...walk("src/app/(marketing)"), ...walk("src/app/(home)")].filter(
      (f) => f.endsWith(".tsx") && !f.includes(".test."),
    );
    expect(pages.filter((f) => readFileSync(f, "utf8").includes("font-serif"))).toEqual([]);
  });
});
