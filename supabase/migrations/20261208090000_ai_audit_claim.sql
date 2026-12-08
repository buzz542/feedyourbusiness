-- Migration `ai_audit_claim` (docs/PAID-FIX.md F1, approved by the founder 7 Dec 2026).
--
--   1. ai_audits.owner_id and claimed_at: a finished audit can be carried into one account. The
--      server calls claim_ai_audit for the signed-in user after sign-up, with the report token
--      that user holds. One audit, one owner, claimed once. The email the audit was run with need
--      not be the account's: holding the token is what proves the report is yours to keep.
--   2. Retention. An unclaimed audit keeps its 30 days (unchanged). A claimed audit has no
--      deletion date: it lives as long as the account, is deleted with it (on delete cascade from
--      auth.users), and the owner can delete it at any time. Why that is proportionate:
--        - it is the account's own record of its site and the questions its buyers ask, and the
--          weekly check (F2) compares later runs against it, so a fixed expiry would erase the
--          baseline the user is paying to track;
--        - on claim the visitor's email and IP hash are cleared, so the row keeps nothing about
--          the visitor that the account does not already hold, and nothing about any third person
--          (the email typed into the audit may not be the account holder's);
--        - the report keeps no answer text: brands, counts, the report's cited links (as today)
--          and, per question, only the cited sites and their page type (3 below);
--        - at most 20 claimed audits per account bound what one account keeps.
--   3. ai_audit_report_ok: each per-question entry holds only known keys, and its cited sites
--      only a domain and a page type from a fixed list (roundup, review, community, company,
--      other), set in the app by fixed domain and path rules, never by a model and never by
--      opening the page. A report saved before this migration has no per-question sites, and
--      still passes.
--   4. The owner reads their claimed audits (named columns only: never the token, the email, the
--      IP hash or the deletion date) and deletes them. Nobody but the service role writes.

alter table public.ai_audits
  add column owner_id uuid references auth.users (id) on delete cascade,
  add column claimed_at timestamptz;

alter table public.ai_audits alter column email drop not null;
alter table public.ai_audits alter column ip_hash drop not null;
alter table public.ai_audits alter column delete_after drop not null;

-- Unclaimed: the visitor's email and IP hash, and deletion within 30 days. Claimed: a finished
-- audit with an owner and a claim time, and none of those three.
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
      and delete_after is null)
  );
create index ai_audits_owner_idx on public.ai_audits (owner_id, claimed_at desc)
  where owner_id is not null;

-- The per-question shape of a report. Immutable, so a check constraint can call it.
create function public.ai_audit_report_ok(p_result jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when not (p_result ? 'perQuestion') then true
    when jsonb_typeof(p_result -> 'perQuestion') <> 'array' then false
    else coalesce((
      select bool_and(
        case
          when jsonb_typeof(q) <> 'object' then false
          when (q - 'question' - 'answered' - 'brands' - 'youNamed' - 'citations' - 'sources')
               <> '{}'::jsonb then false
          when not (q ? 'sources') then true
          when jsonb_typeof(q -> 'sources') <> 'array' then false
          when jsonb_array_length(q -> 'sources') > 20 then false
          else coalesce((
            select bool_and(
              case
                when jsonb_typeof(s) <> 'object' then false
                when (s - 'domain' - 'type') <> '{}'::jsonb then false
                when jsonb_typeof(s -> 'domain') <> 'string' then false
                when char_length(s ->> 'domain') not between 1 and 253 then false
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
  select a.id, a.owner_id, a.status, a.delete_after into v_audit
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
  select count(*) into v_count from public.ai_audits where owner_id = p_user_id;
  if v_count >= 20 then
    return 'limit';
  end if;
  update public.ai_audits
     set owner_id = p_user_id,
         claimed_at = p_now,
         delete_after = null,
         email = null,
         ip_hash = null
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
