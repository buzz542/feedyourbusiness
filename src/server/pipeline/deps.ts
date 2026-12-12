import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { recheckTick } from "@/server/audit/recheck";
import { loadRecheckConfig, recheckEnabled } from "@/server/audit/recheck-config";
import { createAuditRecheckHandler } from "@/server/audit/recheck-trigger";
import { createSupabaseRecheckStore } from "@/server/audit/supabase-recheck";
import { createAnthropicBatchClientFromEnv } from "@/server/llm/anthropic-batch";
import { loadAllowlist } from "@/server/auth/allowlist";
import { collectSources } from "@/sources/registry";
import { createClassifier } from "@/server/classify/classifier";
import { createSpendCapCheck } from "@/server/classify/spend";
import { createSupabaseProfileStore } from "@/server/classify/supabase-profiles";
import { createDigestHandler } from "@/server/email/digest";
import { createResendMailer } from "@/server/email/mailer";
import { createSupabaseDigestStore } from "@/server/email/supabase-digest";
import { createLlmFromEnv, type Llm } from "@/server/llm";
import { loadSpendCaps } from "@/server/llm/config";
import { createSupabaseUsageStore } from "@/server/llm/supabase-usage";
import { authorHasher, type AuthorHasher } from "@/server/privacy/author-hash";
import { createSourceFetch } from "@/server/net/source-fetch";
import { createDraftJobHandler, createDraftQueue } from "@/server/drafts/pregenerate";
import { createReplyDrafter } from "@/server/drafts/drafter";
import { createSupabaseDrafterStore } from "@/server/drafts/supabase-drafts";
import { newDraftableCards } from "@/server/drafts/supabase-pregen";
import { draftCap, replyBudgetUsd } from "@/server/drafts/rules";
import { allowlistedProducts } from "./collectable";
import { createCollectHandler } from "./collect";
import { createCollectStep } from "./collect-step";
import { entitlementsFor } from "@/server/billing/tiers";
import { costPerUnitFor, dailyBudgetFor, monthlyCapFor, SOURCE_USER_AGENT } from "./config";
import { createPurgeHandler, type CronDeps } from "./cron";
import { createDeletionSyncHandler } from "./deletion-sync";
import {
  collectTermsFor,
  createOwnerEmailLookup,
  createSupabaseCollectStore,
  createSupabaseDeletionStore,
  createSupabaseFirstRun,
  recheckProducts,
} from "./supabase-collect";
import {
  collectableRows,
  createSupabaseBudgetStore,
  createSupabaseJobStore,
  purgeExpired,
} from "./supabase-jobs";

/**
 * The cron routes' dependencies (docs/PLAN.md 7.2, 13). Only kinds with a handler are enqueued, so
 * a kind is switched on here when its step exists: purge, deletion sync, collect, the first run and
 * the daily email now; synthesis and the Monday digest with their milestones. Every collect source
 * is off by default, so collect and deletion sync have nothing to do until one is switched on. The
 * model client, the author pepper, the spend caps and the mailer are read on first use, so a
 * missing key never stops the purge.
 */
export function createServerCronDeps(): CronDeps {
  const admin = createSupabaseAdminClient();
  const sources = collectSources();
  const ownerEmail = createOwnerEmailLookup(admin);
  const allowed = async (row: { id: string; owner_id: string }) =>
    (await allowlistedProducts([row], ownerEmail, loadAllowlist())).length > 0;
  // The product owner's plan (profiles.plan, written only by the Stripe webhook), or null.
  const ownerPlan = async (productId: string): Promise<string | null> => {
    const product = await admin
      .from("products")
      .select("owner_id")
      .eq("id", productId)
      .maybeSingle();
    if (product.error || !product.data) return null;
    const profile = await admin
      .from("profiles")
      .select("plan")
      .eq("id", product.data.owner_id)
      .maybeSingle();
    return profile.error ? null : (profile.data?.plan ?? null);
  };
  const suggestionsAllowed = async (productId: string) =>
    entitlementsFor(await ownerPlan(productId)).suggestedReplies;
  const sourceFor = (id: string) => collectSources().find((s) => s.id === id) ?? null;

  let llm: Llm | undefined;
  let hasher: AuthorHasher | undefined;
  const classifier = createClassifier({
    llm: { callStructured: (call) => (llm ??= createLlmFromEnv()).callStructured(call) },
    profiles: createSupabaseProfileStore(admin),
  });
  const usage = createSupabaseUsageStore(admin);
  // Read when a collect job runs, so a bad cap value never stops the purge or deletion sync.
  const spendCap = (productId: string) =>
    createSpendCapCheck({ usage, caps: loadSpendCaps(), clock: { now: () => new Date() } })(
      productId,
    );
  const ready = () => {
    if (!process.env.ANTHROPIC_API_KEY) return "ModelKeyMissing";
    try {
      hasher ??= authorHasher();
    } catch {
      return "AuthorPepperMissing";
    }
    return null;
  };
  const budget = createSupabaseBudgetStore(admin);
  const recheckStore = createSupabaseRecheckStore(admin);

  const collectHandler = createCollectHandler({
    sourceFor,
    // Each source's own fetch, bound to its own hosts (2.1.9), never the combined safeFetch.
    fetchFor: (source) => createSourceFetch(source),
    budget,
    terms: (productId, source) => collectTermsFor(admin, productId, source.id, allowed),
    process: createCollectStep({
      store: createSupabaseCollectStore(admin),
      classifier,
      hash: (source, key) => (hasher ??= authorHasher())(source, key),
    }),
    spendCap,
    ready,
    monthlyCap: (source) => monthlyCapFor(source),
    budgetFor: (source) => dailyBudgetFor(source),
    // The owner's plan: Growth and up collect twice the daily units (GR5).
    budgetFactor: async (productId) => entitlementsFor(await ownerPlan(productId)).feedBudgetFactor,
    costFor: (source) => costPerUnitFor(source),
    userAgent: SOURCE_USER_AGENT,
    firstRun: createSupabaseFirstRun(admin, () =>
      collectSources()
        .filter((source) => costPerUnitFor(source) === 0)
        .map((source) => source.id),
    ),
    // Suggested replies for the new cards, so they are ready when the Reply tab opens.
    drafts: createDraftQueue({
      store: createSupabaseJobStore(admin),
      enabled: () => Boolean(process.env.ANTHROPIC_API_KEY),
      // Starter has no suggested replies (the founder, 12 Dec 2026).
      allowed: suggestionsAllowed,
      cards: (productId, since) => newDraftableCards(admin, productId, since),
    }),
  });
  // One job per card, run one at a time by the runner (src/server/drafts/pregenerate.ts).
  const draftHandler = createDraftJobHandler({
    allowed: suggestionsAllowed,
    draft: (productPostId) =>
      createReplyDrafter({
        llm: (llm ??= createLlmFromEnv()),
        store: createSupabaseDrafterStore(admin, admin),
        clock: { now: () => new Date() },
        cap: draftCap(),
        monthlyBudgetUsd: replyBudgetUsd(),
      })(productPostId),
  });

  return {
    store: createSupabaseJobStore(admin),
    handlers: {
      // The first paid run of Get found: asks for the owner's run; the daily batch submits it.
      audit_recheck: createAuditRecheckHandler({ store: recheckStore, enabled: recheckEnabled }),
      purge: createPurgeHandler((now) => purgeExpired(admin, now)),
      collect: collectHandler,
      draft_replies: draftHandler,
      // The first run after checkout: twice the budget; its window and the feed minimum follow how
      // niche the product is (src/server/pipeline/breadth.ts).
      first_run: collectHandler,
      digest_daily: createDigestHandler({
        store: createSupabaseDigestStore(admin),
        mailer: () => {
          try {
            return createResendMailer();
          } catch {
            return null;
          }
        },
        siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL ?? "",
        secret: () => process.env.APP_HMAC_SECRET,
      }),
      // Deletion sync needs no model: Hacker News and Bluesky existence checks, X lookups (its
      // deletion compliance) and the Reddit re-check.
      deletion_sync: createDeletionSyncHandler({
        sourceFor,
        fetchFor: (source) => createSourceFetch(source),
        store: createSupabaseDeletionStore(admin),
        budget,
        recheckCap: (source) => monthlyCapFor(source, process.env, "recheck"),
        costFor: (source) => costPerUnitFor(source),
        userAgent: SOURCE_USER_AGENT,
      }),
    },
    // Read when the re-run starts, so a missing key or a bad cap never stops the jobs before it.
    recheck: () =>
      recheckTick({
        store: recheckStore,
        batch: createAnthropicBatchClientFromEnv(),
        usage,
        llm: (llm ??= createLlmFromEnv()),
        caps: loadSpendCaps(),
        config: loadRecheckConfig(),
        clock: { now: () => new Date() },
      }),
    recheckProducts: (from, to) => recheckProducts(admin, from, to),
    // Before launch, only accounts on SIGNUP_ALLOWLIST (12.10).
    products: async () =>
      allowlistedProducts(await collectableRows(admin), ownerEmail, loadAllowlist()),
    sources,
    clock: () => new Date(),
  };
}
