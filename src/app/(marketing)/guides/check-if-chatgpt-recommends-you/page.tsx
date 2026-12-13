import type { Metadata } from "next";
import Link from "next/link";
import { articleSchema } from "@/lib/seo";

const TITLE = "How to check if ChatGPT recommends your business";
const DESCRIPTION =
  "A plain, step by step way to see whether AI assistants name your business when your buyers ask, and what to fix on your own site.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/guides/check-if-chatgpt-recommends-you" },
};

/**
 * A how-to guide (docs/claims.md "guide-ai-visibility"): what a person can do by hand, then that
 * our free audit does it for them. No statistics, no promises about rankings.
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
              path: "/guides/check-if-chatgpt-recommends-you",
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
          More buyers now ask an AI assistant such as ChatGPT, Claude or Gemini what to use instead
          of searching a list of links. Whether your business is named in those answers is something
          you can check yourself, with no tools.
        </p>
      </header>

      <section className="space-y-3" aria-labelledby="steps">
        <h2 id="steps" className="text-2xl tracking-tight">
          Check it yourself
        </h2>
        <ol className="list-decimal space-y-4 pl-6">
          <li>
            <strong>Write the questions your buyers ask.</strong> Use the problem, not your product
            name. For example: what is the best tool for chasing late invoices, how do I stop
            clients paying late, or alternatives to a tool you compete with.
          </li>
          <li>
            <strong>Ask each question in a fresh chat, in more than one assistant.</strong> Answers
            change between assistants and between runs, so ask more than once and look for patterns,
            not a single answer.
          </li>
          <li>
            <strong>Write down which brands are named and which sites are cited.</strong> The sites
            an answer cites show where the assistant found its information.
          </li>
          <li>
            <strong>Fix the basics of your own site.</strong> Make sure search engines may index
            your home page, that it names its canonical address, that it has one clear title, a
            description and a single main heading, that your sitemap can be found, that the text is
            in the HTML your server sends, and that a page says plainly what you do and what it
            costs.
          </li>
          <li>
            <strong>Be useful where the answers come from.</strong> If answers cite directories,
            comparison articles or community threads, those are the places a real mention can help.
            Write honest, helpful posts there. Never fake a review.
          </li>
        </ol>
      </section>

      <section className="space-y-3" aria-labelledby="honest">
        <h2 id="honest" className="text-2xl tracking-tight">
          What nobody can promise
        </h2>
        <p>
          No tool or agency can promise that an assistant will name you. Answers vary and change.
          What you can do is check regularly, fix what is fixable, and earn mentions from sites that
          answers already trust.
        </p>
      </section>

      <section className="space-y-3 rounded-3xl bg-panel p-6" aria-labelledby="audit">
        <h2 id="audit" className="text-2xl tracking-tight">
          Or run the free audit
        </h2>
        <p>
          The FeedYourBusiness audit asks an AI assistant the questions your buyers ask, shows which
          brands it names and which sites it cites, and checks your site&apos;s basics. It needs no
          account.
        </p>
        <p>
          <Link href="/ai-audit" className="font-medium underline underline-offset-4">
            Run the free AI audit
          </Link>
        </p>
      </section>
    </article>
  );
}
