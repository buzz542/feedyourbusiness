-- Migration `ai_audit_run_questions_harden` (follows `ai_audit_run_questions`; review findings, 9 Dec 2026).
--   1. ai_audit_run_questions_ok: the duplicate-place test moves inside the CASE, so a value that is
--      not a list is answered false without evaluating anything else.
--   2. record_claim_run: if the per-question list were ever refused by the check, the first run is
--      still written, without the list, instead of being dropped.
-- Not applied to production until the founder says yes (docs/PLAN.md section 0, item 7).

create or replace function public.ai_audit_run_questions_ok(p_questions jsonb, p_asked integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_questions) is distinct from 'array' then false
    when jsonb_array_length(p_questions) > least(15, p_asked) then false
    when (select count(distinct x ->> 'i') <> count(*)
            from jsonb_array_elements(p_questions) as x) then false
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
  end
$$;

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
  begin
    insert into public.ai_audit_runs
      (audit_id, owner_id, run_at, trigger, questions_asked, questions_where_named, brand_counts,
       per_question)
    values (a.id, a.owner_id, coalesce(a.run_at, a.claimed_at), 'claim', v_asked, v_named, v_brands,
            v_questions)
    on conflict (audit_id) where trigger = 'claim' do nothing;
  exception
    when check_violation then
      -- A per-question list the check refuses must not cost the run: keep it without the list.
      insert into public.ai_audit_runs
        (audit_id, owner_id, run_at, trigger, questions_asked, questions_where_named, brand_counts)
      values (a.id, a.owner_id, coalesce(a.run_at, a.claimed_at), 'claim', v_asked, v_named, v_brands)
      on conflict (audit_id) where trigger = 'claim' do nothing;
  end;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    return;
end;
$$;
revoke all on function public.record_claim_run(uuid) from public, anon, authenticated;
grant execute on function public.record_claim_run(uuid) to service_role;
