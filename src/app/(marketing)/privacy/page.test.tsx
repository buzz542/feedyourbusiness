import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadDenylist } from "../../../../compliance/lib/denylist.mjs";
import { checkCopy, claimNumbers } from "../../../../compliance/lib/scan-copy";
import { PROCESSOR_HOSTS } from "@/server/net/hosts";
import { isLaunchSource, sources } from "@/sources/registry";
import AcceptableUse from "../acceptable-use/page";
import Cookies from "../cookies/page";
import { PROCESSORS } from "../_components/processors";
import { SiteFooter } from "../_components/site-footer";
import Terms from "../terms/page";
import Privacy from "./page";

/** Legal drafts (docs/PLAN.md 12.9, M9). */

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const privacy = text(renderToStaticMarkup(<Privacy />));

describe("privacy notice", () => {
  it("says how long a free audit is kept, anonymous and once claimed into an account (PAID-FIX F1)", () => {
    expect(privacy).toContain(
      "We keep your site address, your email, your questions and a report of brand names and cited links for 30 days, then delete them.",
    );
    // The report's own-site check and Hacker News count (10 Dec 2026): a count only, kept 6 hours.
    expect(privacy).toContain("(run by Algolia) to count recent posts that mention them.");
    expect(privacy).toContain(
      "We keep the check and the count for up to 6 hours, so reloading the report does not repeat them, then discard them.",
    );
    expect(privacy).toContain(
      "If you create an account from the report and add the audit to it, we keep the site address, the questions and the report, with the sites each answer cited and what kind of site each is, until you delete the audit or your account. When you add it, we delete the email address and the hashed connection details the audit was run with, and the links to the pages each answer cited, keeping only the site names.",
    );
    expect(privacy).toContain(
      "Anyone who has the report link can still open the report, but only you can delete it once it is in your account. Anyone who has the link can also add the audit to their own account first, for example a colleague you forwarded it to, and after that you can no longer delete it.",
    );
  });

  it("names a processor for every processor host in hosts.ts", () => {
    for (const host of PROCESSOR_HOSTS)
      expect(
        PROCESSORS.some((p) => p.hosts.includes(host)),
        host,
      ).toBe(true);
    for (const p of PROCESSORS) expect(privacy).toContain(`${p.name}: ${p.purpose}.`);
  });

  it("names every launch collect source and every vendor, and says X is not collected", () => {
    for (const s of sources) {
      if (s.mode !== "collect" || !isLaunchSource(s)) continue;
      expect(privacy).toContain(s.displayName);
      if (s.vendor) expect(privacy).toContain(s.vendor.name);
    }
    expect(privacy).toContain("We collect public posts from Hacker News, Bluesky and Reddit.");
    expect(privacy).toContain("We do not collect posts from X.");
    expect(privacy).not.toMatch(/Reddit and X posts|X through/);
  });

  it("names X, how it is collected and its 7 days once X is switched on (2 Dec 2026)", () => {
    vi.stubEnv("SOURCE_X_ENABLED", "true");
    try {
      const on = text(renderToStaticMarkup(<Privacy />));
      expect(on).toContain("We collect public posts from Hacker News, Bluesky, Reddit and X.");
      expect(on).toContain("Hacker News, Bluesky and X through their official APIs");
      expect(on).toContain("Reddit and X posts are deleted from FeedYourBusiness 7 days");
      expect(on).not.toContain("We do not collect posts from X.");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("states the vendor's snapshot retention, or that Reddit stays off until it does", () => {
    expect(privacy).toMatch(/keeps the snapshots it delivers to us (for|will be stated)/);
  });

  it("says retention by source, the removal form, and the ICO", () => {
    expect(privacy).toContain(
      "Reddit posts are deleted from FeedYourBusiness 7 days after we collect them",
    );
    expect(privacy).toContain("remove my post form");
    expect(privacy).toContain("Information Commissioner");
  });
});

describe("cookies page", () => {
  it("lists the Supabase session cookie, its numbered parts and the PKCE verifier", () => {
    const cookies = text(renderToStaticMarkup(<Cookies />));
    expect(cookies).toContain("-auth-token");
    expect(cookies).toContain("numbered parts");
    expect(cookies).toContain("-code-verifier");
  });
});

describe("every legal page", () => {
  it("is linked from the footer of every page", () => {
    const footer = renderToStaticMarkup(<SiteFooter />);
    for (const href of [
      "/privacy",
      "/terms",
      "/acceptable-use",
      "/cookies",
      "/remove-my-post",
      "/sources",
    ])
      expect(footer).toContain(`href="${href}"`);
  });

  it("passes the copy gate as rendered, is in force, and has no placeholders left (launch, 2 Dec 2026)", () => {
    const claims = claimNumbers(readFileSync("docs/claims.md", "utf8"));
    for (const [name, Page] of [
      ["privacy", Privacy],
      ["terms", Terms],
      ["acceptable-use", AcceptableUse],
      ["cookies", Cookies],
    ] as const) {
      const t = text(renderToStaticMarkup(<Page />));
      expect(t, name).not.toContain("Draft for legal review");
      expect(t, name).not.toMatch(/before launch|solicitor|to be confirmed/i);
      expect(t, name).toContain("Last updated 13 December 2026.");
      expect(checkCopy([{ text: t, line: 1 }], name, loadDenylist(), claims), name).toEqual([]);
    }
  });

  it("names who runs the service and how to reach them, in the terms and the privacy notice", () => {
    for (const Page of [Privacy, Terms]) {
      const t = text(renderToStaticMarkup(<Page />));
      expect(t).toContain("tobyburrows1@icloud.com");
    }
  });

  it("sets out the 14-day right to cancel and how refunds work", () => {
    const t = text(renderToStaticMarkup(<Terms />));
    expect(t).toContain("14 days");
    expect(t).toMatch(/refund/i);
    expect(t).toMatch(/days you have used/);
  });

  it("refunds the first payment in full when asked within 24 hours of it", () => {
    const t = text(renderToStaticMarkup(<Terms />));
    expect(t).toContain(
      "If you ask within 24 hours of your first payment, we refund that payment in full.",
    );
  });

  it("describes the code-verifier cookie as used by password reset links, not sign-in links", () => {
    const t = text(renderToStaticMarkup(<Cookies />));
    expect(t).toContain("password reset link");
    expect(t).not.toContain("ask for a sign-in link");
  });

  it("shows the contact email in the footer, and no placeholder about launch", () => {
    const footer = text(renderToStaticMarkup(<SiteFooter />));
    expect(footer).toContain("tobyburrows1@icloud.com");
    expect(footer).not.toMatch(/before launch/i);
  });
});

describe("privacy notice, the customers step (the founder, 13 Dec 2026)", () => {
  const sentence =
    "we also search Reddit for public posts where someone asks for what your site offers";

  it("names the Reddit search, its provider and its seven days only while the step is on", () => {
    expect(privacy).not.toContain(sentence);
    vi.stubEnv("AI_AUDIT_CUSTOMERS_ENABLED", "1");
    try {
      const on = text(renderToStaticMarkup(<Privacy />));
      expect(on).toContain(sentence);
      expect(on).toContain("through our data provider, Bright Data");
      expect(on).toContain("for 7 days, then delete them");
      expect(on).toContain("We keep nothing about who wrote them");
      const claims = claimNumbers(readFileSync("docs/claims.md", "utf8"));
      expect(checkCopy([{ text: on, line: 1 }], "privacy", loadDenylist(), claims)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
