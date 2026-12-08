-- Migration `ai_audit_runs` (docs/TASKS.md G5; docs/PLAN.md 6.9).
--
-- The weekly AI check for a paying user (docs/PAID-FIX.md section 3): the claimed audit's questions
-- are asked again, and each run is kept so the Get found tab can draw a simple chart.
--
--   1. ai_audit_runs: one row per run of a claimed audit: when, why (trigger 'claim', 'first_paid'
--      or 'weekly'), how many questions were answered, in how many of them the user's brand was
--      named, and per brand how many answers named it. Brand names and counts only, in the same
--      fixed, bounded shape as the report (no answer text, no link, no page). Kept 52 weeks,
--      deleted with the audit and with the account (on delete cascade). The owner reads their
--      own; only the service role writes, and it can only insert: a failed run never deletes
--      history.
--   2. ai_audit_run_queue: the bookkeeping for the re-runs, which are asked through Anthropic's
--      Message Batches API from the daily cron: one item per user per UTC day (idempotent),
--      queued, submitted with the batch id, then done, failed or expired. Server only.
--   3. claim_ai_audit also records the first run ('claim') from the claimed report, and a backfill
--      does the same for audits already claimed.
--   4. The jobs table gains the kinds 'audit_recheck' (the first paid run, enqueued when a
--      subscription moves from trialing to active) and 'draft_replies' (suggested replies written
--      ahead of time for new Reply cards).
--   5. Functions for the server: the weekly candidates, the idempotent enqueue (only for an active
--      subscription), the items ready to submit, housekeeping, and the 52 week purge.
-- Not applied to production: the founder's yes comes first (docs/PLAN.md section 0, item 7).

-- 4. jobs kinds.
alter table public.jobs drop constraint jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check
  check (kind in ('collect', 'deletion_sync', 'purge', 'synthesize', 'digest_daily', 'digest_weekly',
                  'first_run', 'audit_recheck', 'draft_replies'));

-- 1. The shape of a run's brand counts: at most 30 entries, each a name (1 to 80 characters), a
-- whole count that cannot exceed the questions asked, and whether it is the user's own brand. No
-- other key, so an answer's text has no place to go. Immutable, so a check constraint can call it.
create function public.ai_audit_run_brands_ok(p_brands jsonb, p_asked integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_brands) is distinct from 'array' then false
    when jsonb_array_length(p_brands) > 30 then false
    else coalesce((
      select bool_and(
        case
          when jsonb_typeof(b) <> 'object' then false
          when (b - 'name' - 'answers' - 'isYou') <> '{}'::jsonb then false
          when jsonb_typeof(b -> 'name') is distinct from 'string' then false
          when char_length(b ->> 'name') not between 1 and 80 then false
          when jsonb_typeof(b -> 'answers') is distinct from 'number' then false
          when (b ->> 'answers') !~ '^[0-9]+$' then false
          when (b ->> 'answers')::numeric > p_asked then false
          else coalesce(jsonb_typeof(b -> 'isYou') = 'boolean', false)
        end)
      from jsonb_array_elements(p_brands) as b), true)
  end
$$;
revoke all on function public.ai_audit_run_brands_ok(jsonb, integer) from public, anon, authenticated;
grant execute on function public.ai_audit_run_brands_ok(jsonb, integer) to service_role;

create table public.ai_audit_runs (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.ai_audits (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- The queue item that produced it (null for the claim run): one run per item.
  queue_id uuid unique,
  run_at timestamptz not null,
  trigger text not null check (trigger in ('claim', 'first_paid', 'weekly')),
  questions_asked smallint not null check (questions_asked between 1 and 15),
  questions_where_named smallint not null
    check (questions_where_named between 0 and 15 and questions_where_named <= questions_asked),
  brand_counts jsonb not null,
  created_at timestamptz not null default now(),
  constraint ai_audit_runs_brands_shape
    check (public.ai_audit_run_brands_ok(brand_counts, questions_asked))
);
create unique index ai_audit_runs_one_claim on public.ai_audit_runs (audit_id) where trigger = 'claim';
create index ai_audit_runs_audit_idx on public.ai_audit_runs (audit_id, run_at desc);
create index ai_audit_runs_owner_idx on public.ai_audit_runs (owner_id, run_at desc);

alter table public.ai_audit_runs enable row level security;
revoke all on public.ai_audit_runs from anon, authenticated, service_role;
grant select on public.ai_audit_runs to authenticated;
grant select, insert on public.ai_audit_runs to service_role;
create policy ai_audit_runs_deny_anon on public.ai_audit_runs
  for all to anon using (false) with check (false);
create policy ai_audit_runs_select_own on public.ai_audit_runs
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- 2. The queue of re-runs. Server only.
create table public.ai_audit_run_queue (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.ai_audits (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  trigger text not null check (trigger in ('first_paid', 'weekly')),
  due_day date not null,
  status text not null default 'queued'
    check (status in ('queued', 'submitted', 'done', 'failed', 'expired', 'skipped')),
  batch_id text check (batch_id ~ '^msgbatch_[A-Za-z0-9_-]{1,100}$'),
  -- The model-spend reservation held for the run until its results are read (llm_begin_call).
  reservation_id uuid,
  submitted_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  -- One item per user per UTC day: asking twice in a day adds nothing.
  constraint ai_audit_run_queue_one_a_day unique (owner_id, due_day)
);
create index ai_audit_run_queue_status_idx on public.ai_audit_run_queue (status, created_at);
create index ai_audit_run_queue_audit_idx on public.ai_audit_run_queue (audit_id);
alter table public.ai_audit_runs
  add constraint ai_audit_runs_queue_fk
  foreign key (queue_id) references public.ai_audit_run_queue (id) on delete set null;

alter table public.ai_audit_run_queue enable row level security;
revoke all on public.ai_audit_run_queue from anon, authenticated, service_role;
grant select, insert, update on public.ai_audit_run_queue to service_role;
create policy ai_audit_run_queue_deny_all on public.ai_audit_run_queue
  for all to anon, authenticated using (false) with check (false);

-- 3. The first run, from a claimed report. Defensive on purpose: a report with odd brand entries
-- keeps only the clean ones, and nothing here can make a claim fail.
create function public.record_claim_run(p_audit_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  a record;
  v_asked integer;
  v_named integer;
  v_brands jsonb;
begin
  select id, owner_id, run_at, claimed_at, result into a
    from public.ai_audits
   where id = p_audit_id and owner_id is not null and status = 'done';
  if not found or a.result is null then
    return;
  end if;
  if jsonb_typeof(a.result -> 'answered') is distinct from 'number'
     or (a.result ->> 'answered') !~ '^[0-9]+$' then
    return;
  end if;
  v_asked := least((a.result ->> 'answered')::numeric, 15)::integer;
  if v_asked < 1 then
    return;
  end if;
  v_named := 0;
  if jsonb_typeof(a.result -> 'brandNamedIn') = 'number' and (a.result ->> 'brandNamedIn') ~ '^[0-9]+$' then
    v_named := least((a.result ->> 'brandNamedIn')::numeric, v_asked)::integer;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'name', t.e ->> 'name',
           'answers', (t.e ->> 'answers')::integer,
           'isYou', (t.e -> 'isYou') = 'true'::jsonb) order by t.ord), '[]'::jsonb)
    into v_brands
    from (
      select e, ord
        from jsonb_array_elements(
               case when jsonb_typeof(a.result -> 'brands') = 'array' then a.result -> 'brands'
                    else '[]'::jsonb end) with ordinality as x(e, ord)
       where case
               when jsonb_typeof(e) <> 'object' then false
               when jsonb_typeof(e -> 'name') is distinct from 'string' then false
               when char_length(e ->> 'name') not between 1 and 80 then false
               when jsonb_typeof(e -> 'answers') is distinct from 'number' then false
               when (e ->> 'answers') !~ '^[0-9]+$' then false
               else (e ->> 'answers')::numeric <= v_asked
             end
       order by ord
       limit 30
    ) as t;
  insert into public.ai_audit_runs
    (audit_id, owner_id, run_at, trigger, questions_asked, questions_where_named, brand_counts)
  values (a.id, a.owner_id, coalesce(a.run_at, a.claimed_at), 'claim', v_asked, v_named, v_brands)
  on conflict (audit_id) where trigger = 'claim' do nothing;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    return;
end;
$$;
revoke all on function public.record_claim_run(uuid) from public, anon, authenticated;
grant execute on function public.record_claim_run(uuid) to service_role;

-- claim_ai_audit as in 20261208090000_ai_audit_claim.sql, plus the call that records the first run.
create or replace function public.claim_ai_audit(p_token text, p_user_id uuid, p_now timestamptz)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_audit record;
  v_count integer;
begin
  if p_token is null or p_user_id is null or p_now is null then
    raise exception 'claim_ai_audit needs a token, a user and a time' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_audit_claim:' || p_user_id::text));
  select a.id, a.owner_id, a.status, a.delete_after, a.result into v_audit
    from public.ai_audits a
   where a.token = p_token
     for update;
  if not found or (v_audit.owner_id is null and v_audit.delete_after <= p_now) then
    return 'not_found';
  end if;
  if v_audit.owner_id = p_user_id then
    return 'already_yours';
  end if;
  if v_audit.owner_id is not null then
    return 'taken';
  end if;
  if v_audit.status <> 'done' then
    return 'not_ready';
  end if;
  if jsonb_typeof(v_audit.result -> 'sources') is not null
     and (jsonb_typeof(v_audit.result -> 'sources') <> 'array'
          or exists (select 1 from jsonb_array_elements(v_audit.result -> 'sources') as e(s)
                      where jsonb_typeof(s) <> 'object')) then
    return 'not_ready';
  end if;
  select count(*) into v_count from public.ai_audits where owner_id = p_user_id;
  if v_count >= 20 then
    return 'limit';
  end if;
  update public.ai_audits
     set owner_id = p_user_id,
         claimed_at = p_now,
         delete_after = null,
         email = null,
         ip_hash = null,
         result = case
           when jsonb_typeof(result -> 'sources') = 'array' then jsonb_set(
             result, '{sources}',
             coalesce((select jsonb_agg(s || '{"urls": []}'::jsonb order by i)
                         from jsonb_array_elements(result -> 'sources') with ordinality as e(s, i)),
                      '[]'::jsonb))
           else result
         end
   where id = v_audit.id;
  perform public.record_claim_run(v_audit.id);
  return 'claimed';
end;
$$;

-- Audits claimed before this migration get their first run too.
do $$
declare
  r record;
begin
  for r in select id from public.ai_audits where owner_id is not null and status = 'done' loop
    perform public.record_claim_run(r.id);
  end loop;
end;
$$;

-- 5a. The owners due a look: the latest claimed audit of each owner whose subscription is active
-- (never trialing, past_due, canceled or anything else), with what the app needs to decide: the last
-- run, the last attempt (a run asked for, whatever came of it), the failed attempts since the last
-- success, and whether an item is already open. The decision (7 days, one retry) is the app's.
create function public.ai_audit_recheck_candidates()
returns table (
  audit_id uuid,
  owner_id uuid,
  last_run_at timestamptz,
  last_attempt_at timestamptz,
  failed_streak integer,
  open_item boolean
)
language sql
stable
set search_path = ''
as $$
  with latest as (
    select distinct on (a.owner_id) a.id, a.owner_id
      from public.ai_audits a
      join public.profiles p on p.id = a.owner_id
     where a.owner_id is not null and a.status = 'done' and p.subscription_status = 'active'
     order by a.owner_id, a.claimed_at desc, a.created_at desc
  )
  select l.id,
         l.owner_id,
         (select max(r.run_at) from public.ai_audit_runs r where r.audit_id = l.id),
         (select max(q.created_at) from public.ai_audit_run_queue q where q.owner_id = l.owner_id),
         (select count(*)::integer from public.ai_audit_run_queue q
           where q.owner_id = l.owner_id
             and q.status in ('failed', 'expired')
             and q.created_at > coalesce(
                   (select max(d.created_at) from public.ai_audit_run_queue d
                     where d.owner_id = l.owner_id and d.status = 'done'), '-infinity'::timestamptz)),
         exists (select 1 from public.ai_audit_run_queue q
                  where q.owner_id = l.owner_id and q.status in ('queued', 'submitted'))
    from latest l
$$;
revoke all on function public.ai_audit_recheck_candidates() from public, anon, authenticated;
grant execute on function public.ai_audit_recheck_candidates() to service_role;

-- 5b. Ask for a run of the owner's latest claimed audit, once per owner and UTC day. 'queued', or
-- why not: 'exists' (already asked today), 'not_active' (the subscription is not active: never for
-- trialing, past_due or canceled) or 'no_audit'.
create function public.enqueue_ai_audit_recheck(p_owner uuid, p_trigger text, p_day date)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_audit uuid;
  v_status text;
  v_rows integer;
begin
  if p_trigger not in ('first_paid', 'weekly') then
    raise exception 'unknown trigger' using errcode = '22023';
  end if;
  select p.subscription_status into v_status from public.profiles p where p.id = p_owner;
  select a.id into v_audit
    from public.ai_audits a
   where a.owner_id = p_owner and a.status = 'done'
   order by a.claimed_at desc, a.created_at desc
   limit 1;
  if v_audit is null then
    return 'no_audit';
  end if;
  if v_status is distinct from 'active' then
    return 'not_active';
  end if;
  insert into public.ai_audit_run_queue (audit_id, owner_id, trigger, due_day)
  values (v_audit, p_owner, p_trigger, p_day)
  on conflict (owner_id, due_day) do nothing;
  get diagnostics v_rows = row_count;
  return case when v_rows = 1 then 'queued' else 'exists' end;
end;
$$;
revoke all on function public.enqueue_ai_audit_recheck(uuid, text, date) from public, anon, authenticated;
grant execute on function public.enqueue_ai_audit_recheck(uuid, text, date) to service_role;

-- 5c. Queued items to submit: skips (and marks 'skipped') the items of owners whose subscription
-- is no longer active, then returns the rest, a first paid run before a weekly one, oldest first,
-- with what the batch needs: the questions and brand of the audit.
create function public.ai_audit_queue_ready(p_now timestamptz, p_limit integer)
returns table (
  queue_id uuid,
  audit_id uuid,
  owner_id uuid,
  trigger text,
  brand text,
  domain text,
  questions jsonb
)
language plpgsql
set search_path = ''
as $$
begin
  update public.ai_audit_run_queue q
     set status = 'skipped', finished_at = p_now
   where q.status = 'queued'
     and not exists (select 1 from public.profiles p
                      where p.id = q.owner_id and p.subscription_status = 'active');
  return query
    select q.id, q.audit_id, q.owner_id, q.trigger, a.brand, a.domain, a.questions
      from public.ai_audit_run_queue q
      join public.ai_audits a on a.id = q.audit_id
     where q.status = 'queued' and a.status = 'done' and a.brand is not null
     order by (q.trigger = 'first_paid') desc, q.created_at, q.id
     limit greatest(p_limit, 0);
end;
$$;
revoke all on function public.ai_audit_queue_ready(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.ai_audit_queue_ready(timestamptz, integer) to service_role;

-- 5d. Housekeeping: a queued item untouched for 3 days fails; a submission that never got a batch
-- id (a crash) fails after a day; a batch not collected within 3 days has expired (batches end
-- within 24 hours). A failed or expired item is an attempt, never a deletion of history.
create function public.ai_audit_queue_tidy(p_now timestamptz)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_rows integer;
begin
  update public.ai_audit_run_queue
     set status = case
           when status = 'submitted' and batch_id is not null then 'expired'
           else 'failed'
         end,
         finished_at = p_now
   where (status = 'queued' and created_at < p_now - interval '3 days')
      or (status = 'submitted' and batch_id is null
          and coalesce(submitted_at, created_at) < p_now - interval '1 day')
      or (status = 'submitted' and batch_id is not null
          and coalesce(submitted_at, created_at) < p_now - interval '3 days');
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function public.ai_audit_queue_tidy(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_audit_queue_tidy(timestamptz) to service_role;

-- 5e. Retention: runs and queue items are kept 52 weeks (364 days). Security definer, because the
-- service role cannot delete from either table; this is the only way a run is ever deleted before
-- its audit or account goes.
create function public.ai_audit_runs_purge(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_runs integer;
begin
  if p_now is null then
    raise exception 'ai_audit_runs_purge needs a time' using errcode = '22023';
  end if;
  delete from public.ai_audit_runs where run_at < p_now - interval '364 days';
  get diagnostics v_runs = row_count;
  delete from public.ai_audit_run_queue
   where created_at < p_now - interval '364 days' and status not in ('queued', 'submitted');
  return v_runs;
end;
$$;
revoke all on function public.ai_audit_runs_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_audit_runs_purge(timestamptz) to service_role;
