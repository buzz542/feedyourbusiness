-- Migration `proof` (the founder's brief, 6 Dec 2026: "proof it worked").
--
--   1. tracked_links: a short link on FeedYourBusiness that sends a visitor to the user's own site
--      with UTM tags. The destination must be on the site the user gave for their product (or a
--      subdomain), so a link cannot point at an arbitrary host. The product's site is what the user
--      typed at onboarding: it is not verified, so this narrows the redirect, it does not prove
--      ownership. The code is made here, never chosen. At most 50 a product.
--   2. link_clicks: one number per link per day. No row per click: no address, no browser, no
--      time of day, nothing that could single a visitor out. Written only by record_link_click.
--   3. customer_marks: "this became a customer", with optional revenue. A mark holds no name, no
--      email and no text. At most 1000 a product.

create table public.tracked_links (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
    check (code ~ '^[0-9a-f]{10}$'),
  destination text not null
    check (char_length(destination) between 9 and 500 and destination ~ '^https://'),
  platform text check (platform in ('reddit', 'x', 'bluesky', 'hackernews', 'other')),
  label text check (label is null or char_length(label) between 1 and 60),
  created_at timestamptz not null default now()
);
create index tracked_links_product_idx on public.tracked_links (product_id, created_at desc);

-- A destination is the product's own site (or a subdomain), over https, with no credentials or
-- port. Serialized per product, so parallel inserts cannot pass the limit of 50.
create function public.check_tracked_link()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_site text;
  v_host text;
  v_authority text := substring(new.destination from '^https://([^/?#]*)');
  v_count integer;
begin
  select lower(regexp_replace(substring(p.url from '^https?://([^/?#:@]*)'), '^www\.', ''))
    into v_site
    from public.products p
   where p.id = new.product_id
     for no key update;
  if v_site is null or v_site = '' then
    raise exception 'a tracked link needs a product with a site' using errcode = 'check_violation';
  end if;
  -- Letters, digits, dots and hyphens only: no credentials, port, backslash, space, control or
  -- percent-encoded character, which a browser could read as another host than the one checked here.
  if v_authority is null or v_authority !~* '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' then
    raise exception 'a tracked link needs a plain host name' using errcode = 'check_violation';
  end if;
  v_host := lower(regexp_replace(v_authority, '^www\.', ''));
  if v_host <> v_site and right(v_host, char_length(v_site) + 1) <> '.' || v_site then
    raise exception 'a tracked link must point at the product''s own site' using errcode = 'check_violation';
  end if;
  select count(*) into v_count from public.tracked_links where product_id = new.product_id;
  if v_count >= 50 then
    raise exception 'a product has at most 50 tracked links' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.check_tracked_link() from public, anon, authenticated;
create trigger tracked_links_check
  before insert on public.tracked_links
  for each row execute function public.check_tracked_link();

alter table public.tracked_links enable row level security;
revoke all on public.tracked_links from anon, authenticated;
grant select, delete on public.tracked_links to authenticated;
grant insert (product_id, destination, platform, label) on public.tracked_links to authenticated;
grant all on public.tracked_links to service_role;

create policy tracked_links_select_own on public.tracked_links
  for select to authenticated
  using (exists (select 1 from public.products p
                  where p.id = tracked_links.product_id and p.owner_id = (select auth.uid())));
create policy tracked_links_insert_own on public.tracked_links
  for insert to authenticated
  with check (exists (select 1 from public.products p
                       where p.id = tracked_links.product_id and p.owner_id = (select auth.uid())));
create policy tracked_links_delete_own on public.tracked_links
  for delete to authenticated
  using (exists (select 1 from public.products p
                  where p.id = tracked_links.product_id and p.owner_id = (select auth.uid())));

create table public.link_clicks (
  link_id uuid not null references public.tracked_links (id) on delete cascade,
  day date not null,
  n integer not null default 0 check (n >= 0),
  primary key (link_id, day)
);
alter table public.link_clicks enable row level security;
revoke all on public.link_clicks from anon, authenticated;
grant select on public.link_clicks to authenticated;
grant all on public.link_clicks to service_role;
create policy link_clicks_select_own on public.link_clicks
  for select to authenticated
  using (exists (select 1 from public.tracked_links l
                   join public.products p on p.id = l.product_id
                  where l.id = link_clicks.link_id and p.owner_id = (select auth.uid())));

-- The redirect route calls this with the service role. It counts one click for the day (unless
-- p_count is false, for crawlers and previews) and hands back where to send the visitor.
create function public.record_link_click(p_code text, p_now timestamptz, p_count boolean default true)
returns table (destination text, platform text, code text)
language plpgsql
set search_path = ''
as $$
declare
  v_link record;
begin
  select l.id, l.destination, l.platform, l.code into v_link
    from public.tracked_links l where l.code = p_code;
  if not found then
    return;
  end if;
  if p_count then
    insert into public.link_clicks (link_id, day, n)
    values (v_link.id, (p_now at time zone 'utc')::date, 1)
    on conflict (link_id, day) do update set n = public.link_clicks.n + 1;
  end if;
  return query select v_link.destination, v_link.platform, v_link.code;
end;
$$;
revoke all on function public.record_link_click(text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.record_link_click(text, timestamptz, boolean) to service_role;

create table public.customer_marks (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  product_post_id uuid unique references public.product_posts (id) on delete set null,
  tracked_link_id uuid references public.tracked_links (id) on delete set null,
  revenue_minor integer check (revenue_minor between 0 and 2000000000),
  currency text check (currency in ('GBP', 'USD', 'EUR')),
  created_at timestamptz not null default now(),
  constraint customer_marks_revenue_pair check ((revenue_minor is null) = (currency is null))
);
create index customer_marks_product_idx on public.customer_marks (product_id, created_at desc);
create index customer_marks_link_idx on public.customer_marks (tracked_link_id)
  where tracked_link_id is not null;

create function public.check_customer_mark()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform 1 from public.products where id = new.product_id for no key update;
  select count(*) into v_count from public.customer_marks where product_id = new.product_id;
  if v_count >= 1000 then
    raise exception 'a product has at most 1000 customer marks' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.check_customer_mark() from public, anon, authenticated;
create trigger customer_marks_check
  before insert on public.customer_marks
  for each row execute function public.check_customer_mark();

alter table public.customer_marks enable row level security;
revoke all on public.customer_marks from anon, authenticated;
grant select, delete on public.customer_marks to authenticated;
grant insert (product_id, product_post_id, tracked_link_id, revenue_minor, currency)
  on public.customer_marks to authenticated;
grant update (revenue_minor, currency) on public.customer_marks to authenticated;
grant all on public.customer_marks to service_role;

create policy customer_marks_select_own on public.customer_marks
  for select to authenticated
  using (exists (select 1 from public.products p
                  where p.id = customer_marks.product_id and p.owner_id = (select auth.uid())));
create policy customer_marks_insert_own on public.customer_marks
  for insert to authenticated
  with check (
    exists (select 1 from public.products p
             where p.id = customer_marks.product_id and p.owner_id = (select auth.uid()))
    and (customer_marks.product_post_id is null
         or exists (select 1 from public.product_posts pp
                     where pp.id = customer_marks.product_post_id
                       and pp.product_id = customer_marks.product_id))
    and (customer_marks.tracked_link_id is null
         or exists (select 1 from public.tracked_links l
                     where l.id = customer_marks.tracked_link_id
                       and l.product_id = customer_marks.product_id))
  );
create policy customer_marks_update_own on public.customer_marks
  for update to authenticated
  using (exists (select 1 from public.products p
                  where p.id = customer_marks.product_id and p.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.products p
                       where p.id = customer_marks.product_id and p.owner_id = (select auth.uid())));
create policy customer_marks_delete_own on public.customer_marks
  for delete to authenticated
  using (exists (select 1 from public.products p
                  where p.id = customer_marks.product_id and p.owner_id = (select auth.uid())));

-- Totals for the Results tab: per link, all clicks and the last 7 UTC days (today included). Runs as
-- the caller, so row level security shows each user only their own links.
create function public.link_click_totals(p_product_id uuid, p_now timestamptz)
returns table (link_id uuid, total bigint, recent bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id,
         coalesce(sum(c.n), 0)::bigint,
         coalesce(sum(c.n) filter (where c.day > (p_now at time zone 'utc')::date - 7), 0)::bigint
    from public.tracked_links l
    left join public.link_clicks c on c.link_id = l.id
   where l.product_id = p_product_id
   group by l.id;
$$;
revoke all on function public.link_click_totals(uuid, timestamptz) from public, anon;
grant execute on function public.link_click_totals(uuid, timestamptz) to authenticated, service_role;
