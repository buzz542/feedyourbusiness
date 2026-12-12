-- audit_conversion_tiers (the founder's brief, 10 Dec 2026: free audit to trial conversion, and four
-- price tiers). Tested in tests/db/audit-conversion-tiers.test.ts.
--
--   1. profiles.plan takes the paid tiers: 'starter' ($29, Find clients only), 'pro' (the Founder
--      plan, $69, everything today; the stored name is kept so existing customers need no change),
--      'growth' and 'agency'. Only the Stripe webhook writes it (apply_billing_patch), as before.
--   2. events takes three names recorded with no user: audit_started, audit_completed and
--      fix_unlock_clicked, through record_public_event and its daily cap. trial_started was already
--      a name; the webhook now writes it for the user.
--   3. An unclaimed audit may have no email: the email is optional to see results. create_ai_audit
--      skips the per-email limit when there is none. set_ai_audit_email adds one later, once, for
--      the "email me this report" form, under the same per-email limit.
--   4. The weekly re-run of a claimed audit (Get found) is for plans that include Get found: never
--      Starter. The three queue functions check the plan beside the subscription status.
-- Nothing is dropped. No column is added.

-- 1. Plan tiers.
alter table public.profiles drop constraint profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('none', 'starter', 'pro', 'growth', 'agency'));

-- 2. Events.
alter table public.events drop constraint events_name_check;
alter table public.events add constraint events_name_check check (name in (
  'signed_up', 'product_confirmed', 'checkout_started', 'trial_started', 'feed_opened',
  'rivals_opened', 'build_opened', 'post_saved', 'post_replied', 'post_hidden',
  'digest_opened', 'subscription_canceled', 'account_deleted',
  'cta_clicked', 'example_viewed', 'first_conversation_opened', 'first_conversation_saved',
  'audit_started', 'audit_completed', 'fix_unlock_clicked'));

create or replace function public.record_public_event(
  p_name text,
  p_props jsonb,
  p_now timestamptz,
  p_daily_cap integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  day_start timestamptz := date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC';
begin
  if p_name not in ('cta_clicked', 'example_viewed', 'audit_started', 'audit_completed',
                    'fix_unlock_clicked') then
    raise exception 'not a public event' using errcode = 'check_violation';
  end if;
  -- One counter per name and day at a time, so concurrent calls cannot both pass the cap.
  perform pg_advisory_xact_lock(hashtext('record_public_event:' || p_name));
  if (select count(*) from public.events
       where name = p_name and at >= day_start and at < day_start + interval '1 day')
     >= p_daily_cap then
    return false;
  end if;
  insert into public.events (user_id, name, props, at) values (null, p_name, p_props, p_now);
  return true;
end;
$$;
revoke all on function public.record_public_event(text, jsonb, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.record_public_event(text, jsonb, timestamptz, integer)
  to service_role;

-- 3. An unclaimed audit with or without an email. Everything else in the retention rule is as
-- before: an unclaimed audit keeps its IP hash and its 30 days.
alter table public.ai_audits drop constraint ai_audits_retention;
alter table public.ai_audits
  add constraint ai_audits_retention check (
    (owner_id is null
      and claimed_at is null
      and ip_hash is not null
      and delete_after is not null
      and delete_after <= created_at + interval '30 days')
    or
    (owner_id is not null
      and claimed_at is not null
      and status = 'done'
      and email is null
      and ip_hash is null
      and delete_after is null
      and not coalesce(jsonb_path_exists(result, '$.sources[*].urls[*]'), false))
  );

create or replace function public.create_ai_audit(
  p_url text,
  p_domain text,
  p_email text,
  p_ip_hash text,
  p_now timestamptz,
  p_ip_limit integer,
  p_email_limit integer,
  p_global_limit integer
)
returns table (status text, token text)
language plpgsql
set search_path = ''
as $$
declare
  v_day date := (p_now at time zone 'utc')::date;
  v_email text := nullif(lower(trim(p_email)), '');
  v_email_key text := case when v_email is null then null
                           else encode(sha256(convert_to(v_email, 'UTF8')), 'hex') end;
  v_n integer;
  v_token text;
begin
  perform pg_advisory_xact_lock(hashtext('ai_audit_create'));
  delete from public.ai_audit_counters where day < v_day - 1;

  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'global' and c.key = '';
  if coalesce(v_n, 0) >= p_global_limit then
    return query select 'global_limit'::text, null::text;
    return;
  end if;
  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'ip' and c.key = p_ip_hash;
  if coalesce(v_n, 0) >= p_ip_limit then
    return query select 'ip_limit'::text, null::text;
    return;
  end if;
  if v_email_key is not null then
    select c.n into v_n from public.ai_audit_counters c
     where c.day = v_day and c.scope = 'email' and c.key = v_email_key;
    if coalesce(v_n, 0) >= p_email_limit then
      return query select 'email_limit'::text, null::text;
      return;
    end if;
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.ai_audits (token, url, domain, email, ip_hash, created_at, delete_after)
  values (v_token, p_url, p_domain, v_email, p_ip_hash, p_now, p_now + interval '30 days');

  insert into public.ai_audit_counters (day, scope, key, n) values
    (v_day, 'global', '', 1), (v_day, 'ip', p_ip_hash, 1)
  on conflict (day, scope, key) do update set n = public.ai_audit_counters.n + 1;
  if v_email_key is not null then
    insert into public.ai_audit_counters (day, scope, key, n) values (v_day, 'email', v_email_key, 1)
    on conflict (day, scope, key) do update set n = public.ai_audit_counters.n + 1;
  end if;

  return query select 'ok'::text, v_token;
end;
$$;
revoke all on function public.create_ai_audit(text, text, text, text, timestamptz, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.create_ai_audit(text, text, text, text, timestamptz, integer, integer, integer)
  to service_role;

-- 'ok', or why not: 'invalid' (not an email), 'not_found' (unknown, claimed or past its 30 days),
-- 'already' (it has an email), 'email_limit' (this email's audits today are used up).
create function public.set_ai_audit_email(
  p_token text,
  p_email text,
  p_now timestamptz,
  p_email_limit integer
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_day date := (p_now at time zone 'utc')::date;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_email_key text;
  v_current text;
  v_found boolean;
  v_n integer;
begin
  if char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return 'invalid';
  end if;
  v_email_key := encode(sha256(convert_to(v_email, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtext('ai_audit_create'));

  select true, a.email into v_found, v_current
    from public.ai_audits a
   where a.token = p_token and a.owner_id is null and a.delete_after > p_now
   for update;
  if v_found is null then
    return 'not_found';
  end if;
  if v_current is not null then
    return 'already';
  end if;
  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'email' and c.key = v_email_key;
  if coalesce(v_n, 0) >= p_email_limit then
    return 'email_limit';
  end if;

  update public.ai_audits set email = v_email where token = p_token;
  insert into public.ai_audit_counters (day, scope, key, n) values (v_day, 'email', v_email_key, 1)
  on conflict (day, scope, key) do update set n = public.ai_audit_counters.n + 1;
  return 'ok';
end;
$$;
revoke all on function public.set_ai_audit_email(text, text, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.set_ai_audit_email(text, text, timestamptz, integer)
  to service_role;

-- 4. The weekly re-run checks the plan: Get found is in every paid plan except Starter.
create or replace function public.ai_audit_recheck_candidates()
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
       and p.plan in ('pro', 'growth', 'agency')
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

-- 'not_active' now also means "on a plan without Get found".
create or replace function public.enqueue_ai_audit_recheck(p_owner uuid, p_trigger text, p_day date)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_audit uuid;
  v_status text;
  v_plan text;
  v_rows integer;
begin
  if p_trigger not in ('first_paid', 'weekly') then
    raise exception 'unknown trigger' using errcode = '22023';
  end if;
  select p.subscription_status, p.plan into v_status, v_plan
    from public.profiles p where p.id = p_owner;
  select a.id into v_audit
    from public.ai_audits a
   where a.owner_id = p_owner and a.status = 'done'
   order by a.claimed_at desc, a.created_at desc
   limit 1;
  if v_audit is null then
    return 'no_audit';
  end if;
  if v_status is distinct from 'active' or v_plan not in ('pro', 'growth', 'agency') then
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

create or replace function public.ai_audit_queue_ready(p_now timestamptz, p_limit integer)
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
                      where p.id = q.owner_id and p.subscription_status = 'active'
                        and p.plan in ('pro', 'growth', 'agency'));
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
