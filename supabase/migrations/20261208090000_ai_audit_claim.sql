-- Migration `ai_audit_claim` (docs/PAID-FIX.md F1).
--
-- What the founder approved (in principle, 8 Dec 2026; docs/PAID-FIX.md section 4):
--   (a) linking a finished audit to the account of the user who signs up from its report;
--   (b) storing, per question, the cited sites and their page type.
--
-- Retention of a claimed audit (docs/PLAN.md 6.9):
--   Approved by the founder 8 Dec 2026:
--   P1. A claimed audit has no expiry: it lives until its owner deletes it or the account
--       (on delete cascade from auth.users).
--   P2. At most 20 claimed audits per account.
--   P3. The visitor's email and IP hash are cleared at claim.
--   Recommended and applied after the founder's "Okay make those changes" reply to the
--   recommendation; the founder confirms it when reviewing this SQL:
--   P4. Domains only: claim_ai_audit empties each `urls` list in the report's global `sources`,
--       so a claimed audit keeps cited domains and no page path; the retention check holds it.
--       A report whose sources list is malformed is answered 'not_ready'.
-- Reasons: the claimed audit is the account's own record of its site and questions, which the
-- weekly check (F2) compares against, so a fixed expiry would erase that baseline; the email typed
-- into the audit may not be the account holder's, so it is not kept; the report keeps no answer
-- text and, once claimed, no cited page; the cap bounds what one account keeps. Full cited links
-- for F3's action list would be a later decision and a new migration. Not applied anywhere yet.
--
--   1. ai_audits.owner_id and claimed_at. The server calls claim_ai_audit for the signed-in user
--      after sign-up, with the report token that user holds. One audit, one owner, claimed once.
--      The email the audit was run with need not be the account's.
--   2. Retention: an unclaimed audit keeps its 30 days (unchanged); a claimed one as P1 to P4.
--   3. ai_audit_report_ok: each per-question entry holds only known, typed and bounded keys, and its
--      cited sites only a host name and a page type from a fixed list (roundup, review, community,
--      company, other), set in the app by fixed domain and path rules, never by a model and never by
--      opening the page. A report saved before this migration has no per-question sites, and
--      still passes.
--   4. The owner reads their claimed audits (named columns only: never the token, the email, the
--      IP hash or the deletion date) and deletes them. Nobody but the service role writes. The report
--      link (the token) still opens a claimed report for whoever holds it, through the server; the
--      server deletes by token only an unclaimed audit (`owner_id is null`), so only the owner can
--      delete a claimed one.

alter table public.ai_audits
  add column owner_id uuid references auth.users (id) on delete cascade,
  add column claimed_at timestamptz;

alter table public.ai_audits alter column email drop not null;
alter table public.ai_audits alter column ip_hash drop not null;
alter table public.ai_audits alter column delete_after drop not null;

-- Unclaimed: the visitor's email and IP hash, and deletion within 30 days. Claimed: a finished
-- audit with an owner and a claim time, none of those three, and no cited page path in its report.
alter table public.ai_audits drop constraint ai_audits_retention;
alter table public.ai_audits
  add constraint ai_audits_retention check (
    (owner_id is null
      and claimed_at is null
      and email is not null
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
create index ai_audits_owner_idx on public.ai_audits (owner_id, claimed_at desc)
  where owner_id is not null;

-- The per-question shape of a report, as src/server/audit/rules.ts buildReport writes it: at most
-- 15 entries (MAX_QUESTIONS); each a question of at most 200 characters (MAX_QUESTION_CHARS), two
-- booleans, at most 6 brand names (BRANDS_PER_QUESTION) of at most 80 characters, a citation count
-- of 0 to 20 (MAX_CITATIONS_PER_ANSWER) and, from this migration on, at most 20 cited sites, each a
-- host name and a page type. Immutable, so a check constraint can call it.
create function public.ai_audit_report_ok(p_result jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when not (p_result ? 'perQuestion') then true
    when jsonb_typeof(p_result -> 'perQuestion') <> 'array' then false
    when jsonb_array_length(p_result -> 'perQuestion') > 15 then false
    else coalesce((
      select bool_and(
        case
          when jsonb_typeof(q) <> 'object' then false
          when (q - 'question' - 'answered' - 'brands' - 'youNamed' - 'citations' - 'sources')
               <> '{}'::jsonb then false
          when jsonb_typeof(q -> 'question') is distinct from 'string' then false
          when char_length(q ->> 'question') > 200 then false
          when jsonb_typeof(q -> 'answered') is distinct from 'boolean' then false
          when jsonb_typeof(q -> 'youNamed') is distinct from 'boolean' then false
          when jsonb_typeof(q -> 'citations') is distinct from 'number' then false
          when (q ->> 'citations') !~ '^[0-9]+$' then false
          when (q ->> 'citations')::numeric > 20 then false
          when jsonb_typeof(q -> 'brands') is distinct from 'array' then false
          when jsonb_array_length(q -> 'brands') > 6 then false
          when not coalesce((
            select bool_and(jsonb_typeof(b) = 'string' and char_length(b #>> '{}') between 1 and 80)
            from jsonb_array_elements(q -> 'brands') as b), true) then false
          when not (q ? 'sources') then true
          when jsonb_typeof(q -> 'sources') <> 'array' then false
          when jsonb_array_length(q -> 'sources') > 20 then false
          else coalesce((
            select bool_and(
              case
                when jsonb_typeof(s) <> 'object' then false
                when (s - 'domain' - 'type') <> '{}'::jsonb then false
                when jsonb_typeof(s -> 'domain') is distinct from 'string' then false
                when char_length(s ->> 'domain') > 253 then false
                when (s ->> 'domain') !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
                  then false
                else coalesce(s ->> 'type', '') in ('roundup', 'review', 'community', 'company', 'other')
              end)
            from jsonb_array_elements(q -> 'sources') as s), true)
        end)
      from jsonb_array_elements(p_result -> 'perQuestion') as q), true)
  end
$$;
revoke all on function public.ai_audit_report_ok(jsonb) from public, anon, authenticated;
grant execute on function public.ai_audit_report_ok(jsonb) to service_role;

alter table public.ai_audits
  add constraint ai_audits_report_shape
  check (result is null or public.ai_audit_report_ok(result));

-- 'claimed', or why not: 'not_found' (no such token, or past its 30 days), 'not_ready' (the
-- audit has not finished), 'already_yours', 'taken' (another account claimed it first), 'limit'
-- (the account already holds 20). The server calls it with the signed-in user's id.
create function public.claim_ai_audit(p_token text, p_user_id uuid, p_now timestamptz)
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
  -- One claim at a time per account, so parallel claims cannot pass the limit of 20.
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
  -- A sources list that is there but is not a list of objects cannot be reduced to domains below,
  -- so it is not ready to keep (a clean answer, not a retention check violation).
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
         -- Cited domains only (P4: recommended and applied after the founder's "Okay make those
         -- changes" reply to the recommendation; founder to confirm when reviewing this SQL): each
         -- global source keeps its domain, count and whether it is the user's site, and loses its
         -- page links.
         result = case
           when jsonb_typeof(result -> 'sources') = 'array' then jsonb_set(
             result, '{sources}',
             coalesce((select jsonb_agg(s || '{"urls": []}'::jsonb order by i)
                         from jsonb_array_elements(result -> 'sources') with ordinality as e(s, i)),
                      '[]'::jsonb))
           else result
         end
   where id = v_audit.id;
  return 'claimed';
end;
$$;
revoke all on function public.claim_ai_audit(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_ai_audit(text, uuid, timestamptz) to service_role;

-- The owner's read and delete. anon keeps nothing; no API role may insert or update.
drop policy ai_audits_deny_all on public.ai_audits;
create policy ai_audits_deny_anon on public.ai_audits
  for all to anon using (false) with check (false);
revoke all on public.ai_audits from anon, authenticated;
grant select (id, owner_id, domain, url, brand, status, questions, result, run_at, created_at,
              claimed_at)
  on public.ai_audits to authenticated;
grant delete on public.ai_audits to authenticated;
create policy ai_audits_select_own on public.ai_audits
  for select to authenticated
  using (owner_id = (select auth.uid()));
create policy ai_audits_delete_own on public.ai_audits
  for delete to authenticated
  using (owner_id = (select auth.uid()));
