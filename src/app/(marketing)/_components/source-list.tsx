import { isEnabled, isLaunchSource, xCollecting } from "@/sources/registry";
import type { CollectSource, LinkSource, Source } from "@/sources/types";

/**
 * Every launch source as the sources page states it (docs/PLAN.md 4.2, 9.6 item 4, D12): how posts
 * are collected, how long they are kept, and the vendor for a vendor source. `HOW` must have an entry
 * for every launch collect source (`LAUNCH_COLLECT_SOURCES`; a test checks), so a source cannot be
 * added without saying where its posts come from. X joined the launch list on 2 Dec 2026 (F18);
 * its card says whether it is switched on.
 */
export const HOW: Record<string, string> = {
  hackernews: "Through the official Hacker News search API (run by Algolia) and the item API.",
  bluesky:
    "Through the official Bluesky API, from FeedYourBusiness's own Bluesky account. Read only.",
  reddit:
    "Through Bright Data, a web data company that collects public Reddit pages for us. This is not a data license from Reddit.",
  x: "Through the official X API. Read only.",
};

export const NEVER_COLLECTED = [
  "LinkedIn",
  "Facebook",
  "Instagram",
  "TikTok",
  "Threads",
  "YouTube",
  "Discord",
];

/** "A, B and C", with each name once. */
export const listInWords = (names: readonly string[]) => {
  const unique = [...new Set(names)];
  return unique.length < 2
    ? (unique[0] ?? "")
    : `${unique.slice(0, -1).join(", ")} and ${unique[unique.length - 1]}`;
};

const retention = (days: number) =>
  days === 7
    ? "Deleted from FeedYourBusiness 7 days after we collect it."
    : days === 30
      ? "Deleted from FeedYourBusiness 30 days after we collect it."
      : null;

// isEnabled already checks the vendor's clearance for a vendor source, and a source with no vendor
// (Hacker News, Bluesky, X) has none to check.
const isOn = (source: CollectSource) => isEnabled(source);

/**
 * What we never do, and the suggested replies we do offer, naming X only while it is collected
 * (.claude/rules/copy.md). docs/claims.md "never-posts" has both forms.
 */
export const neverPostsLine = (xOn: boolean) =>
  `We never post, reply, vote, follow or message for you on any platform. We can suggest a reply for ${xOn ? "Reddit, X and Bluesky" : "Reddit and Bluesky"} posts that says you built your product; you change it into your own words and post it yourself.`;

export function SourceList({ sources }: { sources: readonly Source[] }) {
  const collect = sources.filter(
    (s): s is CollectSource => s.mode === "collect" && isLaunchSource(s),
  );
  // Only the searches the app offers today: a link source switched off is not listed.
  const links = sources.filter((s): s is LinkSource => s.mode === "link" && isEnabled(s));
  return (
    <>
      <section aria-labelledby="collected" className="mt-8 space-y-4">
        <h2 id="collected" className="text-2xl tracking-tight">
          Posts we collect
        </h2>
        <ul className="space-y-4">
          {collect.map((source) => (
            <li key={source.id} className="rounded-xl border border-rule p-4">
              <h3 className="font-medium">{source.displayName}</h3>
              <p className="mt-1">{HOW[source.id]}</p>
              {source.vendor ? (
                <p className="mt-1 text-sm text-muted">Data provider: {source.vendor.name}.</p>
              ) : null}
              <p className="mt-1 text-sm text-muted">{retention(source.retentionDays)}</p>
              <p className="mt-1 text-sm text-muted">
                {isOn(source) ? "Switched on." : "Not switched on yet."}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="searches" className="mt-8 space-y-3">
        <h2 id="searches" className="text-2xl tracking-tight">
          Searches you open yourself
        </h2>
        {links.length > 0 ? (
          <p>
            For {listInWords(links.map((s) => s.displayName))}, FeedYourBusiness gives you one-tap
            searches for your terms. They open in your own browser. We never fetch or store anything
            from these searches.
          </p>
        ) : null}
        <p>
          We never collect posts from {listInWords(NEVER_COLLECTED)}, and we never collect anything
          from Product Hunt.
        </p>
        <p>{neverPostsLine(xCollecting())}</p>
      </section>
    </>
  );
}
