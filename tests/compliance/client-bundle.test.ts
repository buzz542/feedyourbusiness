import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A client component must not reach server-only code through its value imports (a module that
 * says `import "server-only"`). `next build` fails on it, but
 * `npm run check` does not run a build, so this catches it first (found on 8 Dec 2026, when a
 * client view imported copy from a module that also imported the own-site reader).
 */

const ROOT = path.resolve(import.meta.dirname, "../..");
const VALUE_IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm;
const SIDE_EFFECT_IMPORT = /^\s*import\s+["']([^"']+)["']/gm;

type Files = Readonly<Record<string, string>>;

function resolve(files: Files, from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = `src/${spec.slice(2)}`;
  else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(from), spec);
  else return null;
  for (const c of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base])
    if (c in files) return c;
  return null;
}

const isServerOnly = (src: string) => /^\s*import\s+["']server-only["']/m.test(src);

/** Client components (by path) whose value-import closure reaches server-only code. */
export function clientLeaks(files: Files): string[] {
  const leaks: string[] = [];
  for (const [file, src] of Object.entries(files)) {
    if (!/^\s*["']use client["']/.test(src)) continue;
    const seen = new Set<string>();
    const walk = (f: string): string | null => {
      if (seen.has(f)) return null;
      seen.add(f);
      const text = files[f] ?? "";
      // A "use server" file is a server action boundary: the client gets a reference, not the code.
      if (/^\s*["']use server["']/.test(text)) return null;
      if (f !== file && isServerOnly(text)) return f;
      for (const re of [VALUE_IMPORT, SIDE_EFFECT_IMPORT]) {
        for (const m of text.matchAll(re)) {
          const next = resolve(files, f, m[1] ?? "");
          const hit = next ? walk(next) : null;
          if (hit) return hit;
        }
      }
      return null;
    };
    const hit = walk(file);
    if (hit) leaks.push(`${file} -> ${hit}`);
  }
  return leaks;
}

function readSrc(dir: string, out: Record<string, string> = {}): Record<string, string> {
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    const stat = statSync(path.join(ROOT, rel));
    if (stat.isDirectory()) readSrc(rel, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
      out[rel] = readFileSync(path.join(ROOT, rel), "utf8");
  }
  return out;
}

describe("client components and server-only code", () => {
  it("no client component reaches a server-only module through its imports", () => {
    expect(clientLeaks(readSrc("src"))).toEqual([]);
  });

  it("catches a client view that imports a module which imports a server-only one", () => {
    const files = {
      "src/server/net/reader.ts": 'import "server-only";\n',
      "src/server/audit/check.ts":
        'import { read } from "@/server/net/reader";\nexport const COPY = 1;\n',
      "src/components/view.tsx": '"use client";\nimport { COPY } from "@/server/audit/check";\n',
    };
    expect(clientLeaks(files)).toEqual(["src/components/view.tsx -> src/server/net/reader.ts"]);
  });

  it("stops at a server action file", () => {
    const files = {
      "src/server/net/reader.ts": 'import "server-only";\n',
      "src/app/actions.ts": '"use server";\nimport { x } from "@/server/net/reader";\n',
      "src/components/view.tsx": '"use client";\nimport { go } from "../app/actions";\n',
    };
    expect(clientLeaks(files)).toEqual([]);
  });

  it("allows type-only imports and a pure copy module", () => {
    const files = {
      "src/server/net/reader.ts": 'import "server-only";\n',
      "src/server/audit/copy.ts": "export const COPY = 1;\n",
      "src/components/view.tsx":
        '"use client";\nimport type { X } from "@/server/net/reader";\nimport { COPY } from "@/server/audit/copy";\n',
    };
    expect(clientLeaks(files)).toEqual([]);
  });
});
