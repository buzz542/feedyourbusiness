"use client";

import { ReplyView } from "@/components/app/reply-view";
import { parseFeedParams } from "@/server/store/feed";
import { exampleFeed } from "./fakes";

/**
 * The Reply list with invented cards (docs/DESIGN-V2.md 7). The actions are local fakes: a change
 * is accepted after a short wait, so the optimistic toggles, Undo and the keys can be tried on
 * localhost. Nothing is stored and nothing leaves the page.
 */
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function ReplyPreview({ now }: { now: string }) {
  const { items, drafts } = exampleFeed();
  return (
    <ReplyView
      filter={parseFeedParams({})}
      defaultMin={60}
      feed={{ items, hasMore: false, total: items.length }}
      now={new Date(now)}
      rivals={[]}
      sources={["reddit", "hackernews", "bluesky"]}
      terms={["late invoices"]}
      subreddits={[]}
      links={[]}
      firstRun={null}
      setState={async () => {
        await wait(400);
        return { ok: true };
      }}
      drafts={drafts}
      suggest={async () => ({ kind: "error", message: "Example only." })}
      markSent={async () => ({ ok: true })}
    />
  );
}
