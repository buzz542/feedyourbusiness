import { EmptyState } from "@/components/ui/empty-state";
import { formatMinor } from "@/server/proof/money";
import { shortLink } from "@/server/proof/links";
import type { Money, Results } from "@/server/proof/results";
import { SOURCE_LABELS } from "@/server/reply/tips";
import {
  AddLinkCustomer,
  CopyLink,
  DeleteLinkButton,
  NewLinkForm,
  type CreateLink,
  type DeleteLink,
  type MarkCustomer,
} from "./results-controls";

/**
 * The Results tab (the founder's brief, 6 Dec 2026, "proof it worked"): replies you posted, clicks
 * on your tracked links, and the customers you marked. Every number is counted from something the
 * user did or a link they made. It says plainly what it cannot know: who clicked, and whether a
 * customer came from a reply you did not link.
 */

const money = (list: readonly Money[]) =>
  list.length ? list.map((m) => formatMinor(m.minor, m.currency)).join(" and ") : "none entered";

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-rule bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-serif text-3xl tracking-tight tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-sm text-muted">{note}</p> : null}
    </div>
  );
}

export function ResultsView({
  results,
  siteUrl,
  createLink,
  deleteLink,
  markCustomer,
}: {
  results: Results;
  siteUrl: string;
  createLink: CreateLink;
  deleteLink: DeleteLink;
  markCustomer: MarkCustomer;
}) {
  const { replies, clicks, customers, links } = results;
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-serif text-3xl tracking-tight">Results</h1>
        <p className="max-w-prose text-muted">
          What came of your replies. Replies are the ones you marked as posted. Clicks are counted
          on the tracked links you make here. Customers are the ones you mark yourself.
        </p>
      </header>

      <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Replies you posted"
          value={String(replies.total)}
          note={`${replies.recent} in the last 7 days`}
        />
        <Stat
          label="Clicks on your links"
          value={String(clicks.total)}
          note={`${clicks.recent} in the last 7 days`}
        />
        <Stat
          label="Customers you marked"
          value={String(customers.count)}
          note={`Revenue: ${money(customers.revenue)}`}
        />
      </section>

      {replies.total > 0 ? (
        <p className="text-sm text-muted">
          Posted by platform:{" "}
          {Object.entries(replies.byPlatform)
            .filter(([, n]) => n > 0)
            .map(([platform, n]) => `${SOURCE_LABELS[platform] ?? platform} ${n}`)
            .join(", ")}
          .
        </p>
      ) : null}

      <section aria-labelledby="links-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="links-heading" className="font-serif text-xl tracking-tight">
            Tracked links
          </h2>
          <p className="mt-1 max-w-prose text-sm text-muted">
            A tracked link sends people to your site with UTM tags (source, medium, campaign and the
            link&apos;s code), so your own analytics can see where they came from. We count each
            click and nothing else about the visitor: no cookie, no address, no browser. Suggested
            replies never contain a link, so add one yourself where the community allows it.
          </p>
        </div>
        <NewLinkForm create={createLink} />

        {links.length === 0 ? (
          <EmptyState title="No tracked links yet">
            Make one for a page on your site, then share it where it fits: your profile, a follow up
            or a post of your own.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {links.map((l) => {
              const href = shortLink(siteUrl, l.code);
              return (
                <li
                  key={l.id}
                  className="flex flex-col gap-3 rounded-2xl border border-rule bg-surface p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-ink">{l.name}</p>
                    <p className="text-sm text-muted">
                      {l.platform ? (SOURCE_LABELS[l.platform] ?? l.platform) : "Anywhere"}
                    </p>
                  </div>
                  <p className="break-all text-sm text-muted" data-short-link>
                    {href}
                  </p>
                  <p className="text-sm tabular-nums">
                    {l.clicks} clicks ({l.recentClicks} in the last 7 days), {l.customers}{" "}
                    {l.customers === 1 ? "customer" : "customers"}, revenue {money(l.revenue)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <CopyLink href={href} />
                    <AddLinkCustomer linkId={l.id} mark={markCustomer} />
                    <DeleteLinkButton id={l.id} remove={deleteLink} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="honest-heading" className="flex flex-col gap-2">
        <h2 id="honest-heading" className="font-serif text-xl tracking-tight">
          What these numbers can and cannot tell you
        </h2>
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            A click is a visit by a browser. Crawlers and link previews are not counted, but the
            same person visiting twice counts twice.
          </li>
          <li>
            A customer is counted only when you mark it. People who found you from a reply but never
            used a tracked link will not show up here unless you mark them from their card.
          </li>
          <li>Revenue is what you type, in the currency you pick. We do not convert it.</li>
        </ul>
      </section>
    </div>
  );
}
