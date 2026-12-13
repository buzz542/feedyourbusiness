import Link from "next/link";
import { FirstRunRefresh } from "@/components/app/first-run-refresh";
import type { CustomersView } from "@/server/audit/customers";
import { AuditHeader, AuditSteps } from "./audit-states";
import { UNLOCK } from "./report-fixes";
import { UnlockLink } from "./unlock-link";

/**
 * Step two of the free audit (the founder, 13 Dec 2026): up to five public Reddit posts where
 * someone asks for what the site offers, with our own one-line reason for each. A plain view of
 * data the page loaded, so it is tested with invented posts. Real posts are shown as they are (an
 * excerpt and a link to open on Reddit), never with an author. Nothing here posts or replies.
 */

function Back({ token }: { token: string }) {
  return (
    <Link href={`/ai-audit/${token}`} className="text-sm font-medium underline underline-offset-4">
      Back to your report
    </Link>
  );
}

function Trial({ href, label, priceLine }: { href: string; label: string; priceLine: string }) {
  return (
    <div data-audit-action="" className="flex flex-col gap-3 rounded-3xl bg-panel p-6">
      <h2 className="text-2xl tracking-tight">New posts every day</h2>
      <p className="leading-relaxed">
        These are a first look. The Founder plan searches every day and shows why each post matches.
      </p>
      <UnlockLink href={href} placement="customers" className={UNLOCK.className}>
        {label}
      </UnlockLink>
      <p className="text-sm text-muted">{priceLine}</p>
    </div>
  );
}

export function CustomersStep({
  view,
  token,
  domain,
  unlockHref,
  unlockLabel,
  priceLine,
}: {
  view: CustomersView;
  token: string;
  domain: string;
  unlockHref: string;
  unlockLabel: string;
  priceLine: string;
}) {
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="customers-title" className="flex flex-col gap-6">
        <AuditSteps current="customers" customers />
        <AuditHeader
          eyebrow={`People asking for what ${domain} offers`}
          title={<span id="customers-title">People asking for what you built</span>}
        />
        {view.kind === "searching" ? (
          <div role="status" data-customers="searching" className="flex flex-col gap-3">
            <p className="text-xl leading-snug tracking-tight">Searching Reddit for your buyers.</p>
            <p className="leading-relaxed text-muted">
              This takes a few minutes. This page updates itself, so you can keep it open, or come
              back to this link later.
            </p>
            <FirstRunRefresh />
          </div>
        ) : null}
        {view.kind === "none" ? (
          <p data-customers="none" className="leading-relaxed">
            We did not find a clear match this time. Reddit changes every day, so you can run the
            audit again another day.
          </p>
        ) : null}
        {view.kind === "busy" ? (
          <p data-customers="busy" className="leading-relaxed">
            We search for a limited number of visitors each day, and today&apos;s are used up. Come
            back to this link tomorrow, or start the free trial to see people asking every day.
          </p>
        ) : null}
        {view.kind === "failed" ? (
          <p data-customers="failed" className="leading-relaxed">
            We could not search Reddit just now. Your report is still here.
          </p>
        ) : null}
        {view.kind === "ready" ? (
          <div data-customers="ready" className="flex flex-col gap-4">
            <p className="leading-relaxed text-muted">
              Public Reddit posts that fit what your site offers, with why each one matches. You
              reply yourself, in your own words. We never post for you.
            </p>
            <ol className="flex flex-col gap-4">
              {view.posts.map((post) => (
                <li
                  key={post.url}
                  data-customer=""
                  className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface p-5"
                >
                  {post.community ? (
                    <p className="text-sm font-medium text-muted">{post.community}</p>
                  ) : null}
                  <p className="leading-relaxed">{post.excerpt}</p>
                  <p className="text-sm text-muted">{post.reason}</p>
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-fit text-sm font-medium underline underline-offset-4"
                  >
                    Open on Reddit
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ol>
            <p className="text-sm text-muted">We keep these posts for seven days.</p>
          </div>
        ) : null}
      </section>
      <Trial href={unlockHref} label={unlockLabel} priceLine={priceLine} />
      <Back token={token} />
    </div>
  );
}
