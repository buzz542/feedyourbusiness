import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A plain function exported from a "use client" file cannot be called from a server component:
 * Next.js replaces it with a client reference, and the page fails at render (production, 13 Dec
 * 2026: Get found crashed calling fixCount from site-check-view.tsx). Tests do not see this, since
 * Vitest ignores the directive, so this test checks the imports instead.
 */

const ROOT = path.resolve(import.meta.dirname, "../../src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const isClient = (src: string) => /^\s*["']use client["']/.test(src);

/** Lowercase exported functions and consts: not components, not hooks. */
function plainExports(src: string): string[] {
  const names = [
    ...src.matchAll(/^export (?:async )?function ([a-z]\w*)/gm),
    ...src.matchAll(/^export const ([a-z]\w*)\s*=/gm),
  ].map((m) => m[1]!);
  return names.filter((n) => !/^use[A-Z]/.test(n));
}

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return null;
  for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    try {
      if (statSync(base + ext).isFile()) return base + ext;
    } catch {}
  }
  return null;
}

/** Server files that import a plain function from a client file. */
function serverCallsIntoClient(paths: readonly string[], read: (p: string) => string) {
  const clientPlain = new Map<string, string[]>();
  for (const p of paths) {
    const src = read(p);
    if (isClient(src)) clientPlain.set(p, plainExports(src));
  }
  const problems: string[] = [];
  for (const p of paths) {
    const src = read(p);
    if (isClient(src)) continue;
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
      const target = resolveImport(p, m[2]!);
      const plain = target ? clientPlain.get(target) : undefined;
      if (!plain) continue;
      const names = m[1]!
        .split(",")
        .map((s) =>
          s
            .replace(/^\s*type\s+/, "")
            .split(" as ")[0]!
            .trim(),
        )
        .filter(Boolean);
      for (const n of names)
        if (plain.includes(n)) problems.push(`${path.relative(ROOT, p)} imports ${n}`);
    }
  }
  return problems;
}

describe("the client boundary", () => {
  it("no server file calls a plain function exported from a 'use client' file", () => {
    const all = files(ROOT);
    expect(serverCallsIntoClient(all, (p) => readFileSync(p, "utf8"))).toEqual([]);
  });

  it("catches a planted violation", () => {
    // A real client file, and an invented server file that calls its plain function.
    const real = path.join(ROOT, "components/app/first-run-meter.tsx");
    const planted = path.join(ROOT, "components/app/planted-server.tsx");
    const read = (p: string) =>
      p === planted
        ? 'import { meterPercent } from "./first-run-meter";\n'
        : readFileSync(p, "utf8");
    expect(serverCallsIntoClient([real, planted], read)).toEqual([
      "components/app/planted-server.tsx imports meterPercent",
    ]);
  });
});
