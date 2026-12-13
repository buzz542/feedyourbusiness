import type { Metadata } from "next";
import Link from "next/link";
import { articleSchema } from "@/lib/seo";

const TITLE = "How to find people asking for what you built";
const DESCRIPTION =
  "How to find public posts where someone asks for a tool like yours, and how to reply helpfully without being spammy.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/guides/find-people-asking-for-your-product" },
};

/**
 * A how-to guide (docs/claims.md "guide-find-people"): the manual way, the rules of a good reply,
 * then what FeedYourBusiness does. It never promises customers or results.
 */
export default function Page() {
  return (
    <article className="space-y-8 leading-relaxed">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            articleSchema({
              headline: TITLE,
              description: DESCRIPTION,
              path: "/guides/find-people-asking-for-your-product",
              published: "2026-12-13",
              modified: "2026-12-13",
            }),
          ),
        }}
      />
      <header className="space-y-3">
        <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">{TITLE}</h1>
        <p className="text-muted">Updated 13 December 2026.</p>
        <p>
          Every day, people post public questions like &quot;is there a tool that does this?&quot;
          If you built that tool, those posts are the warmest introductions you will find. Here is
          how to find them, and how to reply so you are welcome.
        </p>
      </header>

      <section className="space-y-3" aria-labelledby="find">
        <h2 id="find" className="text-2xl tracking-tight">
          Finding the posts
        </h2>
        <ol className="list-decimal space-y-4 pl-6">
          <li>
            <strong>Search for the problem, not your product name.</strong> Buyers describe what
            hurts, such as chasing late invoices, not what you called the fix.
          </li>
          <li>
            <strong>Use the phrases people use when they are looking.</strong> Try looking for,
            recommend, alternative to, and how do you handle.
          </li>
          <li>
            <strong>Search where your buyers talk.</strong> Hacker News, Bluesky, Reddit communities
            and X are all public. Search each one on its own.
          </li>
          <li>
            <strong>Keep a list.</strong> Note the link, what they asked and whether you replied, so
            you do not answer the same thread twice.
          </li>
        </ol>
        <p className="text-muted">
          Doing this by hand every day takes time. That is the job FeedYourBusiness does for you.
        </p>
      </section>

      <section className="space-y-3" aria-labelledby="reply">
        <h2 id="reply" className="text-2xl tracking-tight">
          Replying so you are welcome
        </h2>
        <ul className="list-disc space-y-3 pl-6">
          <li>Help first. Answer the question, even if your product is not the answer.</li>
          <li>Say plainly that you built the product. Never pose as a customer.</li>
          <li>Keep it short. Nobody reads a long reply.</li>
          <li>Leave out links unless the person asks for one.</li>
          <li>
            Read the community&apos;s rules before you post. Many ban self-promotion, and a rule is
            a rule even when your reply is helpful.
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl bg-panel p-6" aria-labelledby="fyb">
        <h2 id="fyb" className="text-2xl tracking-tight">
          Let FeedYourBusiness do the searching
        </h2>
        <p>
          FeedYourBusiness finds public conversations about the problem your product solves, shows
          why each one matches, and suggests a short reply for you to change and post yourself. It
          never posts for you.
        </p>
        <p>
          <Link href="/pricing" className="font-medium underline underline-offset-4">
            See the plans
          </Link>{" "}
          or{" "}
          <Link href="/sources" className="font-medium underline underline-offset-4">
            read where the posts come from
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
