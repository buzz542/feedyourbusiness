-- Migration `audit_customers` (the founder, 13 Dec 2026): the free audit also shows up to five public
-- Reddit posts that fit the visitor's product, before any sign-up.
--
--   1. ai_audits gets the state of that search: starting (a place reserved), searching (the vendor
--      has the job), rating (one page view holds a short lease to rate the posts), ready, none
--      (nothing fit) or failed. The vendor's job handle is kept only while
--      it searches.
--   2. ai_audit_customers: the five best posts. A link, the community, an excerpt of at most 280
--      characters, a time and our own one-line reason. No author, no handle, no hash. Server only,
--      deleted 7 days after they are made (the Reddit retention, docs/PLAN.md D4).
--   3. reserve_ai_audit_customers: one search per finished audit, under a daily limit counted BEFORE
--      anything is paid for. set_ai_audit_customers_handle, finish_ai_audit_customers and
--      fail_ai_audit_customers each change the state once, so two page views cannot both finish it.
--   4. purge_ai_audits also deletes the posts when their 7 days are up.

alter table public.ai_audits
  add column customers_state text
    check (customers_state in ('starting', 'searching', 'rating', 'ready', 'none', 'failed')),
  add column customers_handle text
    check (customers_handle is null or char_length(customers_handle) <= 1000),
  add column customers_started_at timestamptz,
  -- The last vendor check or rating claim: a short lease, so parallel page views cannot all poll
  -- the vendor or all pay for the rating.
  add column customers_checked_at timestamptz;

create table public.ai_audit_customers (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.ai_audits (id) on delete cascade,
  position smallint not null check (position between 1 and 5),
  url text not null check (char_length(url) between 1 and 500),
  community text check (community is null or char_length(community) <= 60),
  excerpt text not null check (char_length(excerpt) between 1 and 280),
  posted_at timestamptz not null,
  reason text not null check (char_length(reason) between 1 and 160),
  created_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '7 days',
  constraint ai_audit_customers_retention check (delete_after <= created_at + interval '7 days'),
  unique (audit_id, position)
);
create index ai_audit_customers_delete_after_idx on public.ai_audit_customers (delete_after);

alter table public.ai_audit_customers enable row level security;
revoke all on public.ai_audit_customers from anon, authenticated;
grant all on public.ai_audit_customers to service_role;
create policy ai_audit_customers_deny_all on public.ai_audit_customers
  for all to anon, authenticated using (false) with check (false);

-- The daily limit lives with the other audit counters.
alter table public.ai_audit_counters drop constraint ai_audit_counters_scope_check;
alter table public.ai_audit_counters
  add constraint ai_audit_counters_scope_check
  check (scope in ('ip', 'email', 'global', 'customers'));

-- One search per finished audit. 'reserved' means the caller may now pay for the search; the limit
-- is checked and counted here, before any money is spent.
create function public.reserve_ai_audit_customers(
  p_token text, p_now timestamptz, p_daily_limit integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_audit public.ai_audits%rowtype;
  v_day date := (p_now at time zone 'utc')::date;
  v_n integer;
begin
  select * into v_audit from public.ai_audits where token = p_token for update;
  if not found then return 'not_found'; end if;
  if v_audit.status <> 'done' then return 'not_ready'; end if;
  if v_audit.customers_state is not null then return 'already'; end if;
  insert into public.ai_audit_counters (day, scope, key, n) values (v_day, 'customers', '', 0)
  on conflict (day, scope, key) do nothing;
  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'customers' and c.key = '' for update;
  if v_n >= p_daily_limit then return 'limit'; end if;
  update public.ai_audit_counters set n = n + 1
   where day = v_day and scope = 'customers' and key = '';
  update public.ai_audits
     set customers_state = 'starting', customers_started_at = p_now
   where id = v_audit.id;
  return 'reserved';
end;
$$;

-- starting to searching, once, with the vendor's job handle.
create function public.set_ai_audit_customers_handle(p_token text, p_handle text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  update public.ai_audits
     set customers_state = 'searching', customers_handle = p_handle
   where token = p_token and customers_state = 'starting'
  returning id into v_id;
  return v_id is not null;
end;
$$;

-- A page view may ask the vendor about a search at most once every p_every_seconds: true for the one
-- view that gets to.
create function public.claim_ai_audit_customers_poll(
  p_token text, p_now timestamptz, p_every_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  update public.ai_audits
     set customers_checked_at = p_now
   where token = p_token and customers_state = 'searching'
     and (customers_checked_at is null
          or customers_checked_at <= p_now - make_interval(secs => p_every_seconds))
  returning id into v_id;
  return v_id is not null;
end;
$$;

-- searching to rating: the one page view that pays to rate the posts. A lease: a view that dies
-- mid-rating loses it after p_lease_seconds and another may take over. True for the winner only.
create function public.claim_ai_audit_customers_rating(
  p_token text, p_now timestamptz, p_lease_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  update public.ai_audits
     set customers_state = 'rating', customers_checked_at = p_now
   where token = p_token
     and (customers_state = 'searching'
          or (customers_state = 'rating'
              and customers_checked_at <= p_now - make_interval(secs => p_lease_seconds)))
  returning id into v_id;
  return v_id is not null;
end;
$$;

-- rating to ready or none, once: keeps the best five posts and drops the handle. False when the
-- search is not in that state (another page view finished it first).
create function public.finish_ai_audit_customers(p_token text, p_rows jsonb, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_audit public.ai_audits%rowtype;
  v_row jsonb;
  v_pos smallint := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'finish_ai_audit_customers needs an array' using errcode = '22023';
  end if;
  select * into v_audit from public.ai_audits where token = p_token for update;
  if not found or v_audit.customers_state is distinct from 'rating' then return false; end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    exit when v_pos >= 5;
    v_pos := v_pos + 1;
    insert into public.ai_audit_customers
      (audit_id, position, url, community, excerpt, posted_at, reason, created_at, delete_after)
    values (
      v_audit.id, v_pos, v_row ->> 'url', v_row ->> 'community', v_row ->> 'excerpt',
      (v_row ->> 'posted_at')::timestamptz, v_row ->> 'reason', p_now, p_now + interval '7 days'
    );
  end loop;
  update public.ai_audits
     set customers_state = case when v_pos > 0 then 'ready' else 'none' end,
         customers_handle = null
   where id = v_audit.id;
  return true;
end;
$$;

-- starting, searching or rating to failed, once.
create function public.fail_ai_audit_customers(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  update public.ai_audits
     set customers_state = 'failed', customers_handle = null
   where token = p_token and customers_state in ('starting', 'searching', 'rating')
  returning id into v_id;
  return v_id is not null;
end;
$$;

revoke all on function public.reserve_ai_audit_customers(text, timestamptz, integer)
  from public, anon, authenticated;
revoke all on function public.set_ai_audit_customers_handle(text, text)
  from public, anon, authenticated;
revoke all on function public.claim_ai_audit_customers_poll(text, timestamptz, integer)
  from public, anon, authenticated;
revoke all on function public.claim_ai_audit_customers_rating(text, timestamptz, integer)
  from public, anon, authenticated;
revoke all on function public.finish_ai_audit_customers(text, jsonb, timestamptz)
  from public, anon, authenticated;
revoke all on function public.fail_ai_audit_customers(text) from public, anon, authenticated;
grant execute on function public.reserve_ai_audit_customers(text, timestamptz, integer)
  to service_role;
grant execute on function public.set_ai_audit_customers_handle(text, text) to service_role;
grant execute on function public.claim_ai_audit_customers_poll(text, timestamptz, integer)
  to service_role;
grant execute on function public.claim_ai_audit_customers_rating(text, timestamptz, integer)
  to service_role;
grant execute on function public.finish_ai_audit_customers(text, jsonb, timestamptz)
  to service_role;
grant execute on function public.fail_ai_audit_customers(text) to service_role;

-- Retention: the posts go 7 days after they are made, the audit after 30.
create or replace function public.purge_ai_audits(p_now timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_audits integer;
  v_cache integer;
  v_customers integer;
begin
  if p_now is null then
    raise exception 'purge_ai_audits needs a time' using errcode = '22023';
  end if;
  delete from public.ai_audit_customers where delete_after <= p_now;
  get diagnostics v_customers = row_count;
  delete from public.ai_audits where delete_after <= p_now;
  get diagnostics v_audits = row_count;
  delete from public.ai_audit_cache where asked_at <= p_now - interval '7 days';
  get diagnostics v_cache = row_count;
  delete from public.ai_audit_counters where day < (p_now at time zone 'utc')::date - 1;
  return jsonb_build_object(
    'ai_audits', v_audits, 'ai_audit_cache', v_cache, 'ai_audit_customers', v_customers
  );
end;
$$;
