import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createAnthropicClientFromEnv } from "./anthropic-client";
import { createAnthropicSearchClientFromEnv } from "./anthropic-search";
import { loadSpendCaps } from "./config";
import { createLlm, type Llm } from "./llm";
import { createSupabaseUsageStore } from "./supabase-usage";

export {
  LlmCapError,
  LlmRefusalError,
  LlmSchemaError,
  LlmUnavailableError,
  NEVER_INFER,
} from "./llm";
export type { Llm, SpendCap } from "./llm";

/** The wired wrapper: Anthropic, llm_usage through the service role, the system clock. */
export function createLlmFromEnv(): Llm {
  return createLlm({
    client: createAnthropicClientFromEnv(),
    usage: createSupabaseUsageStore(createSupabaseAdminClient()),
    clock: { now: () => new Date() },
    caps: loadSpendCaps(),
  });
}

/**
 * The same wrapper with web search switched on. Only the free audit's engine uses it (docs/PLAN.md
 * 8.1); every other caller gets `createLlmFromEnv()`, which has no search client.
 */
export function createAuditLlmFromEnv(): Llm {
  return createLlm({
    client: createAnthropicClientFromEnv(),
    search: createAnthropicSearchClientFromEnv(),
    usage: createSupabaseUsageStore(createSupabaseAdminClient()),
    clock: { now: () => new Date() },
    caps: loadSpendCaps(),
  });
}
