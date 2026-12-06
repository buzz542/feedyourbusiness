/**
 * The Results tab's numbers (the founder's brief, 6 Dec 2026, "proof it worked"). Pure. Replies
 * posted are what the user marked sent; clicks are counted on tracked links only; customers are
 * what the user marked. Revenue stays in the currency it was entered in and is never converted.
 */

export interface LinkInput {
  id: string;
  code: string;
  label: string | null;
  platform: string | null;
  destination: string;
  createdAt: Date;
  clicks: number;
  recentClicks: number;
}

export interface CustomerInput {
  id: string;
  productPostId: string | null;
  linkId: string | null;
  revenueMinor: number | null;
  currency: string | null;
  createdAt: Date;
}

export interface Money {
  currency: string;
  minor: number;
}

export interface LinkResult {
  id: string;
  code: string;
  name: string;
  platform: string | null;
  destination: string;
  clicks: number;
  recentClicks: number;
  customers: number;
  revenue: Money[];
}

export interface Results {
  replies: { total: number; recent: number; byPlatform: Record<string, number> };
  clicks: { total: number; recent: number };
  customers: { count: number; withRevenue: number; revenue: Money[] };
  links: LinkResult[];
}

function addRevenue(
  into: Map<string, number>,
  c: Pick<CustomerInput, "revenueMinor" | "currency">,
) {
  if (c.revenueMinor === null || c.currency === null) return;
  into.set(c.currency, (into.get(c.currency) ?? 0) + c.revenueMinor);
}
const toMoney = (m: Map<string, number>): Money[] =>
  [...m.entries()]
    .map(([currency, minor]) => ({ currency, minor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

/** What a link is called: the user's label, else the path of its page. */
function nameOf(link: Pick<LinkInput, "label" | "destination">): string {
  if (link.label) return link.label;
  try {
    const url = new URL(link.destination);
    return url.pathname === "/" ? url.hostname : url.pathname;
  } catch {
    return link.destination;
  }
}

export function buildResults(input: {
  now: Date;
  replies: Record<string, { total: number; recent: number }>;
  links: readonly LinkInput[];
  customers: readonly CustomerInput[];
}): Results {
  const byPlatform: Record<string, number> = {};
  let repliesTotal = 0;
  let repliesRecent = 0;
  for (const [platform, r] of Object.entries(input.replies)) {
    byPlatform[platform] = r.total;
    repliesTotal += r.total;
    repliesRecent += r.recent;
  }

  const all = new Map<string, number>();
  const perLink = new Map<string, { customers: number; revenue: Map<string, number> }>();
  let withRevenue = 0;
  for (const c of input.customers) {
    addRevenue(all, c);
    if (c.revenueMinor !== null) withRevenue += 1;
    if (c.linkId) {
      const entry = perLink.get(c.linkId) ?? { customers: 0, revenue: new Map() };
      entry.customers += 1;
      addRevenue(entry.revenue, c);
      perLink.set(c.linkId, entry);
    }
  }

  const links = input.links
    .map((l): LinkResult => {
      const own = perLink.get(l.id);
      return {
        id: l.id,
        code: l.code,
        name: nameOf(l),
        platform: l.platform,
        destination: l.destination,
        clicks: l.clicks,
        recentClicks: l.recentClicks,
        customers: own?.customers ?? 0,
        revenue: toMoney(own?.revenue ?? new Map()),
      };
    })
    .sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name));

  return {
    replies: { total: repliesTotal, recent: repliesRecent, byPlatform },
    clicks: {
      total: input.links.reduce((n, l) => n + l.clicks, 0),
      recent: input.links.reduce((n, l) => n + l.recentClicks, 0),
    },
    customers: { count: input.customers.length, withRevenue, revenue: toMoney(all) },
    links,
  };
}
