import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { createAnthropicSdk } from "./anthropic-client";
import { fromSearchMessage, toSearchParams } from "./anthropic-search";
import type { BatchClient, BatchItemResult } from "./ports";

/**
 * The Message Batches adapter behind the BatchClient port (docs/TASKS.md G5). Thin: it builds each
 * request with the same `toSearchParams` as a single audit question (so the model, the system text,
 * the one web search tool and its blocked domains are identical and the points are comparable), and
 * maps results back by custom id. It never keeps or returns an error message from the API.
 */

export type BatchesApi = Pick<Anthropic.Messages.Batches, "create" | "retrieve" | "results">;

export function createAnthropicBatchClient(api: BatchesApi): BatchClient {
  return {
    async submit(items) {
      if (items.length === 0) throw new Error("A batch needs at least one request");
      const batch = await api.create({
        requests: items.map((item) => ({
          custom_id: item.customId,
          params: toSearchParams(item.request),
        })),
      });
      return { id: batch.id };
    },

    async state(batchId) {
      const batch = await api.retrieve(batchId);
      return batch.processing_status === "ended" ? "ended" : "in_progress";
    },

    async results(batchId) {
      const out: BatchItemResult[] = [];
      for await (const line of await api.results(batchId)) {
        const result = line.result;
        if (result.type === "succeeded") {
          out.push({
            customId: line.custom_id,
            kind: "succeeded",
            reply: fromSearchMessage(result.message),
          });
        } else {
          out.push({ customId: line.custom_id, kind: result.type });
        }
      }
      return out;
    },
  };
}

/** The wired client. Needs ANTHROPIC_API_KEY; the session's tests never call it. */
export function createAnthropicBatchClientFromEnv(
  env: Record<string, string | undefined> = process.env,
): BatchClient {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  return createAnthropicBatchClient(createAnthropicSdk(apiKey).messages.batches);
}
