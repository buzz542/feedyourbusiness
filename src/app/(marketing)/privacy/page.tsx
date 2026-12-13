import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";
import { auditEmailOptional, customersEnabled } from "@/server/audit/config";
import { googleThreadsEnabled } from "@/server/threads/wiring";
import { isLaunchSource, sources, xCollecting } from "@/sources/registry";
import type { CollectSource } from "@/sources/types";
import { DataProviderNotice } from "../_components/data-provider-notice";
import { LegalDraft, Section } from "../_components/legal-draft";
import { PROCESSORS } from "../_components/processors";
import { listInWords } from "../_components/source-list";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What personal data FeedYourBusiness handles, why, who processes it for us, and your rights.",
  alternates: { canonical: "/privacy" },
};

/**
 * The privacy notice (docs/PLAN.md 2.3, 12.9), in force from launch: for people who use
 * FeedYourBusiness, and the Article 14 notice for people whose public posts it shows. Processors, sources
 * and vendors come from the code (tests compare the lists).
 */
export default function Page() {
  // The launch sources, with X only while it is switched on (2 Dec 2026, F18).
  const xOn = xCollecting();
  const collect = sources.filter(
    (s): s is CollectSource => s.mode === "collect" && isLaunchSource(s) && (s.id !== "x" || xOn),
  );
  return (
    <LegalDraft title="Privacy notice">
      <p>
        FeedYourBusiness shows makers of software public posts where people ask for a tool like
        theirs, so they can reply in their own words. This notice explains what personal data we
        handle, why, and your rights. FeedYourBusiness is the controller. You can contact us about
        your data at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
          {CONTACT_EMAIL}
        </a>
        .
      </p>

      <Section id="authors" title="If you wrote a public post we show">
        <p>
          We collect public posts from {listInWords(collect.map((s) => s.displayName))}.{" "}
          {xOn
            ? "Hacker News, Bluesky and X through their official APIs; Reddit through Bright Data, as set out below."
            : "Hacker News and Bluesky through their official APIs; Reddit through Bright Data, as set out below. We do not collect posts from X."}
        </p>
        <p>
          From each post we keep the link, the community, when it was posted, an excerpt of at most
          280 characters, our own labels for it and a keyed hash of the author&apos;s id. We never
          keep usernames, profile pictures, bios or follower counts. Links to Bluesky posts contain
          the author&apos;s DID, a public id that leads to their handle.
        </p>
        <p>
          We keep only posts our classifier rates relevant. {xOn ? "Reddit and X" : "Reddit"} posts
          are deleted from FeedYourBusiness 7 days after we collect them, and Hacker News and
          Bluesky posts after 30 days. We drop Reddit posts from communities about health,
          sexuality, religion, politics, ethnicity and similar topics, and from user profiles,
          before they are labeled or stored. We never infer anything sensitive about anyone.
        </p>
        <p>
          Why: to show our customers public conversations they can join. Our lawful basis is
          legitimate interests, which we have weighed against yours in a written assessment.
        </p>
        <p>
          You can object, or ask us to delete your posts, with our{" "}
          <Link href="/remove-my-post" className="underline">
            remove my post form
          </Link>
          . We delete what we hold from you on that platform and keep a keyed hash of your id on a
          suppression list, so we never store your posts from it again.
        </p>
      </Section>

      <DataProviderNotice />

      <Section id="users" title="If you use FeedYourBusiness">
        <p>
          We keep your email address, your confirmation that you are 18 or older and accept our
          terms, your product profile, search terms and competitors, the posts you save, hide or
          mark replied, your email preferences, and your subscription status. Stripe handles your
          card; we never see it.
        </p>
        <p>
          If you set a password, Supabase stores it as a salted hash, never as the password itself.
          We cannot read it.
        </p>
        <p>
          When you paste your website, our site reader reads that page and up to 5 more on the same
          site, honoring its robots.txt for every page but the one you pasted, and sends the text to
          Anthropic to draft your product profile. We keep the profile, never the pages. If you
          describe your product instead, we send your description.
        </p>
        <p>
          For each Reddit, X and Bluesky conversation we find for you, we send that post&apos;s
          excerpt and your product profile to Anthropic to write a suggested reply. We keep the
          suggestion and, if you tell us you posted it, the text you posted and when. A suggestion
          you did not post is deleted with its post. One you posted stays until you ask us to delete
          it or you delete your account. You change it and post it yourself; we never post for you.
        </p>
        <p>
          If you run the free AI audit, we send the text of your website to Anthropic to write buyer
          questions, and those questions to Anthropic as well, whose Claude searches the web to
          answer them and names the brands and pages it finds. Anthropic also reads each answer to
          pick out brand names.{" "}
          {auditEmailOptional()
            ? "We keep your site address, your questions, a report of brand names and cited links, and your email if you give it to us for the report, for 30 days, then delete them."
            : "We keep your site address, your email, your questions and a report of brand names and cited links for 30 days, then delete them."}{" "}
          When the report opens, we read your own home page, robots.txt and sitemap to check their
          basics, and we send the brand names the answers gave to the official Hacker News search
          (run by Algolia) to count recent posts that mention them. That search returns a count
          only, no posts. We keep the check and the count for up to 6 hours, so reloading the report
          does not repeat them, then discard them. If you create an account from the report and add
          the audit to it, we keep the site address, the questions and the report, with the sites
          each answer cited and what kind of site each is, until you delete the audit or your
          account. When you add it, we delete the email address and the hashed connection details
          the audit was run with, and the links to the pages each answer cited, keeping only the
          site names. Anyone who has the report link can still open the report, but only you can
          delete it once it is in your account. Anyone who has the link can also add the audit to
          their own account first, for example a colleague you forwarded it to, and after that you
          can no longer delete it. We never keep the answers themselves, and we never open the pages
          they cite. To avoid paying twice for the same question, we keep the brand names and links
          an answer gave, with no link to you, for 7 days, even if you delete your report.
        </p>
        {googleThreadsEnabled() ? (
          <p>
            To show the Reddit threads Google ranks for your buyers, we send up to five of your
            product&apos;s search terms, as Google searches, to our data provider, Bright Data,
            which runs them on Google for us. We keep the results, the links and titles of Reddit
            threads, for up to a day, then discard them. We keep nothing about who wrote them.
          </p>
        ) : null}
        {customersEnabled() ? (
          <p>
            When the report opens, we also search Reddit for public posts where someone asks for
            what your site offers. We do this through our data provider, Bright Data, and we send it
            three of your questions as search terms. Anthropic reads the text of the posts we find,
            with no link and no author, to pick the best five. We keep those five, each as a link, a
            short excerpt, the community and a one-line reason of our own, for 7 days, then delete
            them. We keep nothing about who wrote them, and we never post or reply on Reddit.
          </p>
        ) : null}
        <p>
          If you pay and the audit is in your account, we may ask its questions again when your
          subscription starts and then each week, or every 3 days on the Growth plan, so you can see
          how often your site was named over time. We send them to Anthropic in a batch. From each
          run we keep the date, how many questions were answered, and for each brand name how many
          answers named it, never the answers themselves. We keep these counts for 52 weeks, and
          delete them when you delete the audit or your account.
        </p>
        <p>
          If you make a tracked link, we count its clicks by day and do not store anything about the
          visitor: no cookie, no address and no browser details. If you mark a customer, we keep the
          mark and any revenue you enter, never a name or an email. Both stay until you delete them
          or delete your account.
        </p>
        <p>
          We record a few actions in our own database to see how FeedYourBusiness is used, with no
          cookies, IP addresses or browser details, and keep them for 13 months.
        </p>
        <p>
          Why: to provide the service you signed up for (contract), to bill you (contract and legal
          obligation), and to keep the service secure and improve it (legitimate interests).
        </p>
        <p>
          You can download your data or delete your account in Settings at any time. Deleting your
          account cancels your subscription and deletes your data at once. Stripe keeps billing
          records as its role as merchant of record requires.
        </p>
      </Section>

      <Section id="processors" title="Who processes data for us">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          {PROCESSORS.map((p) => (
            <li key={p.name}>
              {p.name}: {p.purpose}. Where: {p.where}. Transfers: {p.transfer}.
            </li>
          ))}
        </ul>
        <p>
          No collected content is used to train any AI model. We use no advertising or third-party
          analytics.
        </p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>
          You can ask for a copy of your data, its correction or deletion, and you can object to our
          use of it or ask us to restrict it. We answer within one month. Removal requests for posts
          are handled within 30 days, and we aim for 72 hours. Requests we have handled are deleted
          12 months later.
        </p>
        <p>
          If you are unhappy with our answer, you can complain to the Information
          Commissioner&apos;s Office (ICO) at ico.org.uk.
        </p>
        <p>
          Cookies: we use only the ones sign-in needs. See our{" "}
          <Link href="/cookies" className="underline">
            cookies page
          </Link>
          .
        </p>
      </Section>
    </LegalDraft>
  );
}
