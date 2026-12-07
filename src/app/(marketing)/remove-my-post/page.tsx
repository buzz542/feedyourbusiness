import type { Metadata } from "next";
import Link from "next/link";
import { FORM_SOURCES } from "@/server/privacy/removal";
import { sources } from "@/sources/registry";
import { requestRemoval } from "./actions";
import { RemovalForm } from "./removal-form";

export const metadata: Metadata = {
  title: "Remove my post",
  description:
    "Ask FeedYourBusiness to delete the posts we hold from you on a platform and never store your posts from it again.",
  alternates: { canonical: "/remove-my-post" },
};

/** One option per source the form takes, labeled with the registry's display name. */
const FORM_OPTIONS = FORM_SOURCES.map(
  (id) => [id, sources.find((s) => s.id === id)?.displayName ?? id] as const,
);

/** Remove my post (docs/PLAN.md 2.3.5, 4.8): the public form. Every paragraph has a claims row. */
export default function Page() {
  return (
    <article className="space-y-6">
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
        Remove my post
      </h1>
      <p>
        If FeedYourBusiness holds a post you wrote, you can have it removed. We delete the posts we
        hold from you on that platform and add you to our suppression list, so we never store your
        posts from it again.
      </p>
      <p>We handle every request within 30 days, and we aim to do it within 72 hours.</p>
      <RemovalForm submit={requestRemoval} sources={FORM_OPTIONS} />
      <p className="text-sm text-muted">
        We use your email only to handle this request. More in our{" "}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </p>
    </article>
  );
}
