-- Migration `build_themes` (docs/PLAN.md 6.6, M7): what the Build tab keeps each week.
--
--   1. themes.kind (ask, wish, pain from the Build synthesis; opportunity for "What to build next";
--      rival_fix for the Rivals tab's fixes, M6) and themes.theme_key, a slug the next week's
--      synthesis matches to compute the trend. Rows saved before this migration have no key.
--   2. One row per product, week, kind and key, and an index for the week picker.
--   3. save_build_week, for the service role only: replaces one week's Build rows (ask, wish, pain,
--      opportunity) of one product in one transaction, so a failed run never leaves a half-saved
--      week. It keeps rival_fix rows and other weeks, keeps at most 3 example ids, and only ids of
--      posts linked to that product. The weekly synthesis (src/server/build/) computes counts from
--      our labels and checks every title and summary for quotes and handles before it calls this.
--
-- Themes keep no names and no quotes (PLAN 2.3); purge_expired already clears example ids whose
-- posts are gone. Reads stay as before: the owner, through the product (themes_select_own).

alter table public.themes
  add column kind text not null default 'ask'
    check (kind in ('ask', 'wish', 'pain', 'opportunity', 'rival_fix')),
  add column theme_key text check (theme_key ~ '^[a-z0-9-]{1,60}$');

create index themes_product_week_idx on public.themes (product_id, week desc);
create unique index themes_week_key_uq on public.themes (product_id, week, kind, theme_key)
  where theme_key is not null;

create function public.save_build_week(p_product_id uuid, p_week date, p_themes jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_product_id is null or p_week is null then
    raise exception 'save_build_week needs a product and a week' using errcode = '22023';
  end if;
  if extract(isodow from p_week) <> 1 then
    raise exception 'save_build_week: the week must start on a Monday' using errcode = '22023';
  end if;
  if p_themes is null or jsonb_typeof(p_themes) <> 'array' then
    raise exception 'save_build_week needs a list of themes' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_themes) as t
              where jsonb_typeof(t) <> 'object'
                 or coalesce(t ->> 'kind', '') not in ('ask', 'wish', 'pain', 'opportunity')) then
    raise exception 'save_build_week: each theme needs a Build kind' using errcode = '22023';
  end if;

  -- One save per product and week at a time.
  perform pg_advisory_xact_lock(hashtext('build_week:' || p_product_id::text || ':' || p_week::text));

  delete from public.themes
   where product_id = p_product_id
     and week = p_week
     and kind in ('ask', 'wish', 'pain', 'opportunity');

  insert into public.themes
    (product_id, week, kind, theme_key, title, summary, count, trend, example_post_ids)
  select p_product_id,
         p_week,
         t ->> 'kind',
         t ->> 'theme_key',
         t ->> 'title',
         t ->> 'summary',
         (t ->> 'count')::integer,
         coalesce(t ->> 'trend', 'flat'),
         array(
           select e.id::uuid
             from jsonb_array_elements_text(coalesce(t -> 'example_post_ids', '[]'::jsonb))
                  with ordinality as e(id, n)
            where e.id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              and exists (select 1 from public.product_posts pp
                           where pp.product_id = p_product_id and pp.post_id = e.id::uuid)
            order by e.n
            limit 3)
    from jsonb_array_elements(p_themes) as t;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.save_build_week(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.save_build_week(uuid, date, jsonb) to service_role;
