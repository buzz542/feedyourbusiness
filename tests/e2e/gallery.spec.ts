import { E2E_REDESIGN_EMAIL } from "../../playwright.config";
import {
  adminClient,
  choosePassword,
  createConfirmedUser,
  deleteUserByEmail,
  magicLinkPath,
} from "./support/auth";
import { e2eSkipReason } from "./support/guard";
import { test } from "./support/test";
import type { Page } from "@playwright/test";

/**
 * Launch gallery and walkthrough video (the founder, 2 Dec 2026). Runs only when GALLERY=1. The
 * real app on localhost and the development project, with an invented example product and invented
 * posts: no real person's words, handles or emails anywhere.
 */

const OUT = "test-results/gallery";
const EMAIL = E2E_REDESIGN_EMAIL;

const POSTS: {
  source: "reddit" | "hackernews" | "bluesky";
  community: string;
  text: string;
  hl: string;
  relevance: number;
  category: string;
  reason: string;
}[] = [
  {
    source: "reddit",
    community: "r/freelance",
    text: "Does anyone know a tool that chases late invoices for me? I am tired of writing reminder emails every week and two clients are now 45 days overdue.",
    hl: "a tool that chases late invoices for me",
    relevance: 92,
    category: "looking_for_tool",
    reason: "Asks for a tool that sends invoice reminders automatically.",
  },
  {
    source: "hackernews",
    community: "Hacker News",
    text: "Ask HN: How do you handle clients who pay late? Solo consultant here, spending hours every month on awkward follow-up emails.",
    hl: "spending hours every month on awkward follow-up emails",
    relevance: 88,
    category: "pain_point",
    reason: "Describes the manual follow-up work your product automates.",
  },
  {
    source: "bluesky",
    community: "Bluesky",
    text: "Wish my invoicing app would just nudge clients for me when a payment is late instead of me doing it by hand.",
    hl: "nudge clients for me when a payment is late",
    relevance: 84,
    category: "wish",
    reason: "Wishes for automatic late-payment reminders.",
  },
  {
    source: "reddit",
    community: "r/smallbusiness",
    text: "What do you all use for invoice reminders? My accountant suggested automating it but I do not know where to start.",
    hl: "What do you all use for invoice reminders?",
    relevance: 81,
    category: "looking_for_tool",
    reason: "Asks for recommendations for invoice reminder tools.",
  },
  {
    source: "reddit",
    community: "r/Entrepreneur",
    text: "Cash flow is killing me. Half my clients pay 30 days late and chasing them feels like a second job.",
    hl: "chasing them feels like a second job",
    relevance: 74,
    category: "pain_point",
    reason: "Late payments and manual chasing are hurting their cash flow.",
  },
  {
    source: "hackernews",
    community: "Hacker News",
    text: "Show HN feedback thread: anyone built something for agencies to automate payment follow-ups? Would pay for it.",
    hl: "Would pay for it",
    relevance: 70,
    category: "wish",
    reason: "Says they would pay for automated payment follow-ups.",
  },
];

async function seed(): Promise<void> {
  const admin = adminClient();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const id = users.users.find((u) => u.email === EMAIL)!.id;
  await admin.rpc("apply_billing_patch", {
    p_user_id: id,
    p_event_at: new Date().toISOString(),
    p_patch: { subscription_status: "trialing", plan: "pro" },
  });
  const { data: product, error } = await admin
    .from("products")
    .insert({
      owner_id: id,
      name: "Invoicer (example)",
      url: "https://invoicer.example/",
      one_liner: "Chases late invoices for freelancers and small agencies.",
      description:
        "Invoicer sends polite, automatic reminders when a client pays late, so freelancers stop writing follow-up emails by hand.",
      audience: "Freelancers, consultants and small agencies who invoice clients.",
      status: "active",
    })
    .select("id")
    .single();
  if (error || !product) throw new Error(`product insert failed: ${error?.code}`);
  for (const term of [
    "late invoices",
    "invoice reminders",
    "clients who pay late",
    "chasing payments",
  ])
    await admin.from("search_terms").insert({ product_id: product.id, term, intent: "problem" });
  const base = Date.now();
  for (const [i, p] of POSTS.entries()) {
    const at = new Date(base - (i + 1) * 47 * 60_000).toISOString();
    const url =
      p.source === "reddit"
        ? `https://www.reddit.com/${p.community}/comments/example${i}/`
        : p.source === "bluesky"
          ? `https://bsky.app/profile/did:plc:example/post/example${i}`
          : `https://news.ycombinator.com/item?id=example${i}`;
    const { data: postId, error: e1 } = await admin.rpc("ingest_post", {
      p_source: p.source,
      p_external_id: `e2e-gallery-${i}`,
      p_url: url,
      p_excerpt: p.text,
      p_posted_at: at,
      p_author_hash: `e2e-gallery-hash-${i}`,
      p_community: p.community,
      p_now: new Date().toISOString(),
    });
    if (e1) throw new Error(`ingest failed: ${e1.code}`);
    const start = p.text.indexOf(p.hl);
    await admin.from("product_posts").insert({
      product_id: product.id,
      post_id: postId as string,
      relevance: p.relevance,
      category: p.category,
      reason: p.reason,
      highlight_start: start,
      highlight_end: start + p.hl.length,
      created_at: at,
    });
  }
}

/** Hides the dev-server badge and shows a neutral address in place of the test account's. */
const TIDY = `
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal{display:none!important}";
    document.head.appendChild(style);
    const swap = () => {
      for (const el of document.querySelectorAll("p[title]"))
        if (el.textContent?.includes("@example.test")) el.textContent = "you@yourproduct.com";
    };
    swap();
    new MutationObserver(swap).observe(document.body, { childList: true, subtree: true });
  });
`;

async function signIn(page: Page): Promise<void> {
  await page.context().addInitScript(TIDY);
  await page.goto(await magicLinkPath(EMAIL));
  if (page.url().includes("/app/terms")) {
    await page.getByLabel("I am 18 or older").check();
    await page.getByLabel(/I agree to the/).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await choosePassword(page);
    await page.waitForURL((url) => !url.pathname.startsWith("/app/password"));
  }
}

test.describe("launch gallery", () => {
  test.skip(process.env.GALLERY !== "1", "Runs only with GALLERY=1");
  const reason = e2eSkipReason(process.env);
  test.skip(reason !== null, `Skipped: ${reason}`);
  test.setTimeout(180_000);

  test.beforeAll(async () => {
    await createConfirmedUser(EMAIL);
    await seed();
  });
  test.afterAll(async () => {
    await adminClient().from("posts").delete().like("external_id", "e2e-gallery-%");
    await deleteUserByEmail(EMAIL);
  });

  test.describe("stills", () => {
    test.use({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: 2 });
    test("screens", async ({ page }) => {
      await signIn(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/app/reply?view=all");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/1-feed.png` });
      await page.getByRole("button", { name: "Details" }).first().click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${OUT}/2-detail.png` });
      await page.keyboard.press("Escape");
      await page.goto("/app/product");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/3-product.png` });
      await page.goto("/app/reply?view=all&category=looking_for_tool");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/4-intent.png` });
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/pricing");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/5-pricing.png` });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/6-home.png` });
    });
  });

  test.describe("phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
    test("screens", async ({ page }) => {
      await signIn(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/app/reply?view=all");
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${OUT}/7-phone.png` });
    });
  });

  test.describe("video", () => {
    test("walkthrough", async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        recordVideo: { dir: `${OUT}/video`, size: { width: 1280, height: 720 } },
      });
      await context.route("**/*", (route) =>
        /^http:\/\/localhost(:\d+)?\//.test(route.request().url())
          ? route.continue()
          : route.abort("blockedbyclient"),
      );
      const page = await context.newPage();
      await signIn(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/");
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(2500);
      await page.goto("/app/reply?view=all");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(3000);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(2000);
      await page.mouse.wheel(0, -400);
      await page.waitForTimeout(1000);
      await page.getByRole("button", { name: "Details" }).first().click();
      await page.waitForTimeout(4000);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1000);
      await page.getByRole("button", { name: "Save" }).first().click();
      await page.waitForTimeout(2000);
      await page.goto("/app/product");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(2500);
      await context.close();
    });
  });
});
