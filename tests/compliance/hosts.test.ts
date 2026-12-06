import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadDenylist } from "../../compliance/lib/denylist.mjs";
import { formatFindings, isTestFile, walk } from "../../compliance/lib/finding";
import {
  findNetworkPrimitives,
  findServerTools,
  WEB_SEARCH_FILE,
  findRemoteFonts,
  findUnexpectedHosts,
  findVendorHostOutsideReddit,
} from "../../compliance/lib/scan-network";
import { OWN_HOSTS, PROCESSOR_HOSTS, STANDARDS_HOSTS } from "@/server/net/hosts";
import { createOwnSiteFetch, OwnSiteError } from "@/server/net/own-site";
import { PLATFORM_DOMAINS, PLATFORM_WEB_HOSTS } from "@/server/net/platform-hosts";
import { SafeFetchError } from "@/server/net/safe-fetch";
import { safeFetch } from "@/server/net";
import { allowedHosts, declaredHosts, sources } from "@/sources/registry";

/**
 * CI gate `compliance:hosts` (docs/BRIEF.md, "CI gates").
 *   Static:  nothing in application code reaches the network except through safeFetch(), and
 *            every URL literal is on a known host.
 *   Runtime: the wired safeFetch() refuses every host that is not an enabled collect source.
 */

const deny = loadDenylist();
const SCAN_ROOTS = ["src", "emails", "supabase/functions"];
// Scripts too (the F8 capture reaches the vendor), except the Claude Code hooks, which run git and
// npm on the founder's machine and never reach a source.
const files = [
  ...SCAN_ROOTS.flatMap((root) => walk(root)),
  ...walk("scripts").filter((f) => !f.startsWith("scripts/hooks/")),
].filter((f) => /\.(ts|tsx|mts|js|mjs)$/.test(f));

describe("compliance:hosts (static)", () => {
  it("scans real files", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files).toContain("src/server/net/safe-fetch.ts");
    expect(files).toContain("scripts/capture-brightdata-fixture.ts");
  });

  it("fonts and styles are self-hosted: no font CDN, no remote stylesheet URL", () => {
    const styled = SCAN_ROOTS.flatMap((root) => walk(root)).filter((f) =>
      /\.(ts|tsx|mts|js|mjs|css|scss)$/.test(f),
    );
    expect(styled).toContain("src/app/globals.css");
    const findings = styled.flatMap((file) => findRemoteFonts(readFileSync(file, "utf8"), file));
    expect(formatFindings(findings)).toBe("");
  });

  it("no code reaches the network except through safeFetch()", () => {
    const findings = files.flatMap((file) =>
      findNetworkPrimitives(readFileSync(file, "utf8"), file, deny.networkModules),
    );
    expect(formatFindings(findings)).toBe("");
  });

  it("no model call uses a server tool, an MCP server or the Agent SDK (8.1)", () => {
    const llmFiles = ["src", "scripts", "eval", "emails"]
      .flatMap((root) => walk(root))
      .filter((f) => /\.(ts|tsx|mts|js|mjs)$/.test(f) && !isTestFile(f));
    expect(llmFiles).toContain("src/server/llm/anthropic-client.ts");
    // The one exemption is scanned, exists, and holds exactly one web search tool type.
    expect(llmFiles).toContain(WEB_SEARCH_FILE);
    expect(readFileSync(WEB_SEARCH_FILE, "utf8").match(/web_search_\d{8}/g)).toHaveLength(1);
    const findings = llmFiles.flatMap((file) => findServerTools(readFileSync(file, "utf8"), file));
    expect(formatFindings(findings)).toBe("");
  });

  it("every URL literal is on a source, processor, own-domain or standards host", () => {
    const allowed = new Set<string>([
      ...declaredHosts(),
      ...PROCESSOR_HOSTS,
      ...OWN_HOSTS,
      ...STANDARDS_HOSTS,
    ]);
    const findings = files
      .filter((f) => !isTestFile(f))
      .flatMap((file) => findUnexpectedHosts(readFileSync(file, "utf8"), file, allowed));
    expect(formatFindings(findings)).toBe("");
  });
});

describe("compliance:hosts (runtime)", () => {
  afterEach(() => vi.restoreAllMocks());

  const refused = async (url: string) => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(safeFetch(url)).rejects.toBeInstanceOf(SafeFetchError);
    expect(spy).not.toHaveBeenCalled();
  };

  it("refuses hosts that were never on the allowlist", async () => {
    for (const url of [
      "https://example.org/",
      "https://evil.example/",
      "https://169.254.169.254/latest/meta-data/",
      "https://localhost/",
    ]) {
      await refused(url);
    }
  });

  it("refuses every host a link-only source declares: those are for the user's browser, never for us", async () => {
    expect(declaredHosts().length).toBeGreaterThan(0);
    for (const host of declaredHosts()) await refused(`https://${host}/`);
  });

  it("refuses lookalikes of every declared host", async () => {
    for (const host of declaredHosts()) {
      await refused(`https://${host}.evil.example/`);
      await refused(`https://evil.example/${host}`);
      await refused(`https://${host}@evil.example/`);
    }
  });

  it("refuses all hosts when no collect source is enabled", () => {
    expect(allowedHosts({})).toEqual([]);
  });

  it("never lets us fetch a platform's own site, whatever the env says", () => {
    // Route C (docs/PLAN.md, D1): Reddit content arrives through the contracted vendor's API host.
    // We never request reddit.com ourselves, and the other platforms are never collected at all.
    const everythingOn = Object.fromEntries(
      sources.map((s) => [`SOURCE_${s.id.toUpperCase()}_ENABLED`, "true"]),
    );
    const NEVER =
      /reddit|redd\.it|linkedin|facebook|instagram|tiktok|threads|youtube|discord|producthunt/i;
    // Web hosts of platforms we collect through an API: links point there, requests never do.
    const webHosts = new Set(PLATFORM_WEB_HOSTS);
    const hosts = [...allowedHosts(everythingOn), ...sources.flatMap((s) => s.allowedHosts)];
    expect(hosts.filter((h) => NEVER.test(h) || webHosts.has(h))).toEqual([]);
  });

  it("the user's-site fetch refuses every platform domain and subdomain without resolving it", async () => {
    // docs/PLAN.md 2.1.10: fetchOwnSite() never becomes a way to reach a platform.
    const resolve = vi.fn(async () => [{ address: "93.184.216.34", family: 4 as const }]);
    const transport = vi.fn(async () => ({ status: 200, headers: {}, body: "" }));
    const fetchOwnSite = createOwnSiteFetch({ resolve, transport });
    // The minimum list in docs/PLAN.md 12.3, pinned here so shrinking the module's list fails.
    const PLAN_MINIMUM = [
      "reddit.com",
      "redd.it",
      "redditmedia.com",
      "x.com",
      "twitter.com",
      "t.co",
      "linkedin.com",
      "lnkd.in",
      "facebook.com",
      "fb.com",
      "fb.me",
      "instagram.com",
      "threads.net",
      "threads.com",
      "tiktok.com",
      "youtube.com",
      "youtu.be",
      "discord.com",
      "discord.gg",
      "bsky.app",
      "bsky.social",
      "ycombinator.com",
      "hn.algolia.com",
      "hacker-news.firebaseio.com",
      "producthunt.com",
      "indiehackers.com",
      "translate.goog",
      "web.archive.org",
      "archive.org",
      "archive.ph",
      "archive.today",
      "webcache.googleusercontent.com",
    ];
    for (const domain of [...PLAN_MINIMUM, ...PLATFORM_DOMAINS]) {
      for (const url of [`https://${domain}/`, `https://www.${domain}/a`]) {
        const error = await fetchOwnSite(url).catch((e: unknown) => e);
        expect(error, url).toBeInstanceOf(OwnSiteError);
        expect((error as OwnSiteError).code, url).toBe("platform_host");
      }
    }
    expect(resolve).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });
});

describe("compliance:hosts (vendor host)", () => {
  // Code, config, fixtures and the gates themselves: everything but the docs.
  const roots = ["src", "emails", "scripts", "supabase", "tests", "compliance", ".github"];
  const TEXT = /\.(ts|tsx|mts|js|mjs|cjs|json|sql|md|ya?ml|toml|html|css|txt)$/;
  const everything = [
    ...roots.flatMap((root) => walk(root)),
    ...readdirSync(".", { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name),
  ].filter((f) => TEXT.test(f) && f !== "package-lock.json");

  it("names the data vendor's host only in src/sources/reddit*.ts (docs/PLAN.md 2.1.9)", () => {
    expect(everything).toContain("src/sources/reddit-vendor.ts");
    const findings = everything.flatMap((file) =>
      findVendorHostOutsideReddit(readFileSync(file, "utf8"), file),
    );
    expect(formatFindings(findings)).toBe("");
  });
});
