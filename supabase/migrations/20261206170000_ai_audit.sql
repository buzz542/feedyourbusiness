-- Migration `ai_audit` (the founder's brief, 6 Dec 2026: the free "Who does AI recommend?" audit).
--
--   1. ai_audits: one audit per row. The visitor's URL and email, the 10 to 15 questions, and the
--      finished report. The report holds brands and cited links only, never an engine's answer text.
--      Server only (service role): anon and signed-in users get nothing. The 64 character token in
--      the link is the key. Deleted 30 days after it is made.
--   2. ai_audit_cache: per question and engine, the brands and links of an earlier answer, so the same
--      question is not paid for twice in 7 days. Brands and links only.
--   3. ai_audit_counters: the daily limits. Counts live apart from the audits, so deleting an audit
--      does not hand its place back. The email is kept only as a hash. Cleared after 2 days.
--   4. create_ai_audit: limits per IP hash, per email and for the whole site per UTC day, under one lock.
--   5. purge_ai_audits: the retention job's second half (the daily purge calls it).

create table public.ai_audits (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  url text not null check (char_length(url) between 1 and 2048),
  domain text not null check (char_length(domain) between 1 and 253),
  email text not null
    check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  brand text check (brand is null or char_length(brand) between 1 and 80),
  status text not null default 'draft' check (status in ('draft', 'running', 'done', 'failed')),
  questions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 15),
  -- A report has these keys and no others, so an engine's answer text has no place to go.
  result jsonb check (
    result is null
    or (jsonb_typeof(result) = 'object'
        and pg_column_size(result) < 100000
        and (result - 'engine' - 'runDate' - 'note' - 'brand' - 'questionCount' - 'answered'
                    - 'brandNamedIn' - 'brands' - 'perQuestion' - 'sources') = '{}'::jsonb)
  ),
  run_at timestamptz,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '30 days',
  -- 10 to 15 questions to run, a brand to look for, and a finished audit has its report.
  constraint ai_audits_run_needs_questions
    check (status not in ('running', 'done')
           or (jsonb_array_length(questions) between 10 and 15 and brand is not null)),
  constraint ai_audits_done_needs_result check (status <> 'done' or (result is not null and run_at is not null)),
  constraint ai_audits_retention check (delete_after <= created_at + interval '30 days')
);
create index ai_audits_delete_after_idx on public.ai_audits (delete_after);

alter table public.ai_audits enable row level security;
revoke all on public.ai_audits from anon, authenticated;
grant all on public.ai_audits to service_role;
create policy ai_audits_deny_all on public.ai_audits
  for all to anon, authenticated using (false) with check (false);

create table public.ai_audit_cache (
  question_hash text not null check (char_length(question_hash) between 1 and 128),
  engine text not null check (char_length(engine) between 1 and 40),
  result jsonb not null
    check (jsonb_typeof(result) = 'object'
           and (result - 'brands' - 'citations') = '{}'::jsonb
           and pg_column_size(result) < 20000),
  asked_at timestamptz not null,
  primary key (question_hash, engine)
);
create index ai_audit_cache_asked_idx on public.ai_audit_cache (asked_at);

alter table public.ai_audit_cache enable row level security;
revoke all on public.ai_audit_cache from anon, authenticated;
grant all on public.ai_audit_cache to service_role;
create policy ai_audit_cache_deny_all on public.ai_audit_cache
  for all to anon, authenticated using (false) with check (false);

create table public.ai_audit_counters (
  day date not null,
  scope text not null check (scope in ('ip', 'email', 'global')),
  key text not null,
  n integer not null default 0,
  primary key (day, scope, key)
);
alter table public.ai_audit_counters enable row level security;
revoke all on public.ai_audit_counters from anon, authenticated;
grant all on public.ai_audit_counters to service_role;
create policy ai_audit_counters_deny_all on public.ai_audit_counters
  for all to anon, authenticated using (false) with check (false);

-- Status 'ok' with the token, or the limit that refused: 'ip_limit', 'email_limit', 'global_limit'.
create function public.create_ai_audit(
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
  v_email text := lower(trim(p_email));
  v_email_key text := encode(sha256(convert_to(v_email, 'UTF8')), 'hex');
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
  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'email' and c.key = v_email_key;
  if coalesce(v_n, 0) >= p_email_limit then
    return query select 'email_limit'::text, null::text;
    return;
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.ai_audits (token, url, domain, email, ip_hash, created_at, delete_after)
  values (v_token, p_url, p_domain, v_email, p_ip_hash, p_now, p_now + interval '30 days');

  insert into public.ai_audit_counters (day, scope, key, n) values
    (v_day, 'global', '', 1), (v_day, 'ip', p_ip_hash, 1), (v_day, 'email', v_email_key, 1)
  on conflict (day, scope, key) do update set n = public.ai_audit_counters.n + 1;

  return query select 'ok'::text, v_token;
end;
$$;
revoke all on function public.create_ai_audit(text, text, text, text, timestamptz, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.create_ai_audit(text, text, text, text, timestamptz, integer, integer, integer)
  to service_role;

-- Retention: audits 30 days after they are made, cache rows 7 days after they were asked.
create function public.purge_ai_audits(p_now timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_audits integer;
  v_cache integer;
begin
  if p_now is null then
    raise exception 'purge_ai_audits needs a time' using errcode = '22023';
  end if;
  delete from public.ai_audits where delete_after <= p_now;
  get diagnostics v_audits = row_count;
  delete from public.ai_audit_cache where asked_at <= p_now - interval '7 days';
  get diagnostics v_cache = row_count;
  delete from public.ai_audit_counters where day < (p_now at time zone 'utc')::date - 1;
  return jsonb_build_object('ai_audits', v_audits, 'ai_audit_cache', v_cache);
end;
$$;
revoke all on function public.purge_ai_audits(timestamptz) from public, anon, authenticated;
grant execute on function public.purge_ai_audits(timestamptz) to service_role;

-- The audit's own model calls (question writing and brand reading) are logged under their own task.
alter table public.llm_usage drop constraint llm_usage_task_check;
alter table public.llm_usage
  add constraint llm_usage_task_check
  check (task in ('draft', 'classify', 'synthesize', 'preview', 'reply', 'audit'));
alter table public.llm_reservations drop constraint llm_reservations_task_check;
alter table public.llm_reservations
  add constraint llm_reservations_task_check
  check (task in ('draft', 'classify', 'synthesize', 'preview', 'reply', 'audit'));
