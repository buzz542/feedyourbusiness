-- Migration `ai_audit_run_questions` (docs/TASKS.md G10; docs/research/peec-gap.md).
--
-- Each run of a claimed audit also keeps, per question, whether the user's brand was named and its
-- place in the answer, so the Get found tab can show one question's history:
--   1. ai_audit_runs.per_question: a list of { i, named, position }. `i` is the question's place
--      (0 to 14) in the audit's own list, so no question text, no answer text and no brand name is
--      stored here. `position` is 1 to 6 for a named question and null when it is not named or sits
--      below the brands listed per question. At most one entry per question, never more entries than
--      questions asked. Same access as the run: the owner reads, the service role only inserts.
--   2. ai_audit_run_questions_ok: the shape check, immutable so a check constraint can call it.
--   3. ai_audit_run_questions_from_report: builds the list from a stored report (answered
--      questions only; defensive, never raises).
--   4. record_claim_run uses it for the first run, and a backfill fills the claim runs that exist.
-- Not applied to production: the founder's yes comes first (docs/PLAN.md section 0, item 7).

alter table public.ai_audit_runs add column per_question jsonb not null default '[]'::jsonb;

create function public.ai_audit_run_questions_ok(p_questions jsonb, p_asked integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_questions) is distinct from 'array' then false
    when jsonb_array_length(p_questions) > least(15, p_asked) then false
    else coalesce((
      select bool_and(
        case
          when jsonb_typeof(e) <> 'object' then false
          when (e - 'i' - 'named' - 'position') <> '{}'::jsonb then false
          when not (e ? 'i' and e ? 'named' and e ? 'position') then false
          when jsonb_typeof(e -> 'i') is distinct from 'number' then false
          when (e ->> 'i') !~ '^[0-9]+$' then false
          when (e ->> 'i')::numeric > 14 then false
          when jsonb_typeof(e -> 'named') is distinct from 'boolean' then false
          when jsonb_typeof(e -> 'position') = 'null' then true
          when jsonb_typeof(e -> 'position') is distinct from 'number' then false
          when (e ->> 'position') !~ '^[0-9]+$' then false
          when (e ->> 'position')::numeric not between 1 and 6 then false
          else (e -> 'named') = 'true'::jsonb
        end)
      from jsonb_array_elements(p_questions) as e), true)
    and (select count(distinct x ->> 'i') = count(*) from jsonb_array_elements(p_questions) as x)
  end
$$;
revoke all on function public.ai_audit_run_questions_ok(jsonb, integer) from public, anon, authenticated;
grant execute on function public.ai_audit_run_questions_ok(jsonb, integer) to service_role;

alter table public.ai_audit_runs
  add constraint ai_audit_runs_questions_shape
  check (public.ai_audit_run_questions_ok(per_question, questions_asked));

-- From a stored report: one entry per answered question, in order, at most p_max. A report that is
-- missing the list or holds odd entries gives what is clean, and never an error.
create function public.ai_audit_run_questions_from_report(p_result jsonb, p_max integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_brand text := p_result ->> 'brand';
  v_out jsonb;
begin
  if jsonb_typeof(p_result -> 'perQuestion') is distinct from 'array' or v_brand is null then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('i', t.ord - 1, 'named', t.named, 'position', t.pos)
                            order by t.ord), '[]'::jsonb)
    into v_out
    from (
      select x.ord,
             (x.e -> 'youNamed') = 'true'::jsonb as named,
             case
               when (x.e -> 'youNamed') = 'true'::jsonb and jsonb_typeof(x.e -> 'brands') = 'array' then (
                 select case when b.n <= 6 then b.n else null end
                   from (
                     select min(w.n)::integer as n
                       from jsonb_array_elements_text(x.e -> 'brands') with ordinality as w(v, n)
                      where w.v = v_brand
                   ) as b)
               else null
             end as pos
        from jsonb_array_elements(p_result -> 'perQuestion') with ordinality as x(e, ord)
       where jsonb_typeof(x.e) = 'object'
         and (x.e -> 'answered') = 'true'::jsonb
         and x.ord <= 15
       order by x.ord
       limit greatest(least(p_max, 15), 0)
    ) as t;
  return v_out;
exception
  when others then
    return '[]'::jsonb;
end;
$$;
revoke all on function public.ai_audit_run_questions_from_report(jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.ai_audit_run_questions_from_report(jsonb, integer) to service_role;

create or replace function public.record_claim_run(p_audit_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  a record;
  v_asked integer;
  v_named integer;
  v_brands jsonb;
  v_questions jsonb;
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
  v_questions := public.ai_audit_run_questions_from_report(a.result, v_asked);
  insert into public.ai_audit_runs
    (audit_id, owner_id, run_at, trigger, questions_asked, questions_where_named, brand_counts,
     per_question)
  values (a.id, a.owner_id, coalesce(a.run_at, a.claimed_at), 'claim', v_asked, v_named, v_brands,
          v_questions)
  on conflict (audit_id) where trigger = 'claim' do nothing;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    return;
end;
$$;
revoke all on function public.record_claim_run(uuid) from public, anon, authenticated;
grant execute on function public.record_claim_run(uuid) to service_role;

-- Backfill: the claim runs that exist get their per-question list. A list the check refuses is left
-- empty rather than failing the migration.
do $$
declare
  r record;
begin
  for r in
    select ru.id, public.ai_audit_run_questions_from_report(a.result, ru.questions_asked) as q,
           ru.questions_asked
      from public.ai_audit_runs ru
      join public.ai_audits a on a.id = ru.audit_id
     where ru.trigger = 'claim' and ru.per_question = '[]'::jsonb
  loop
    if public.ai_audit_run_questions_ok(r.q, r.questions_asked) then
      update public.ai_audit_runs set per_question = r.q where id = r.id;
    end if;
  end loop;
end;
$$;
