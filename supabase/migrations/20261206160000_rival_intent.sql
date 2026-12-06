-- Migration `rival_intent` (the founder's brief, 6 Dec 2026: competitor switch alerts).
--
--   1. A rival label gets an intent (switching, alternative, complaint, neutral) and a 0 to 100
--      score. Both or neither, only with a rival label, and `switching` always agrees with it.
--      Labels made before this migration have no intent and keep working.
--   2. A product has at most 3 competitors. Only new rows are refused, so a product that already
--      has more keeps them.
--   3. rival_feedback: the owner marks a label wrong. The row is written by record_rival_feedback
--      (service role) and copies OUR label and paraphrase from the card, never text the user typed,
--      so a correction can tune the classifier but never put words in its prompt. The latest 30 per
--      product are kept.
--   4. feed_items also exposes the intent, the score and our paraphrase (still no author column).
--   5. products.switch_alerts: an opt-in email when a new switching post is found. Off by default.

-- 1. Intent and score on the label.
alter table public.product_posts
  add column rival_intent text
    constraint product_posts_rival_intent_check
    check (rival_intent in ('switching', 'alternative', 'complaint', 'neutral')),
  add column rival_intent_score smallint
    constraint product_posts_rival_intent_score_check
    check (rival_intent_score between 0 and 100),
  add constraint product_posts_rival_intent_whole
    check ((rival_intent is null) = (rival_intent_score is null)),
  add constraint product_posts_rival_intent_needs_rival
    check (rival_intent is null or rival_issue is not null),
  add constraint product_posts_rival_intent_switching
    check (rival_intent is null or switching = (rival_intent = 'switching'));

create index product_posts_switching_idx
  on public.product_posts (product_id, created_at desc)
  where rival_intent = 'switching';

-- 2. At most 3 competitors per product: the existing per-product limit (which locks the product
--    row, so parallel inserts cannot pass it) moves from 20 to 3. Only new rows are refused.
drop trigger competitors_per_product on public.competitors;
create trigger competitors_per_product
  before insert on public.competitors
  for each row execute function public.enforce_rows_per_product('3');

-- 3. Feedback on a label.
create table public.rival_feedback (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  product_post_id uuid unique references public.product_posts (id) on delete set null,
  competitor_id uuid references public.competitors (id) on delete set null,
  labeled_intent text not null
    constraint rival_feedback_labeled_check
    check (labeled_intent in ('switching', 'alternative', 'complaint', 'neutral')),
  correct_intent text not null
    constraint rival_feedback_correct_check
    check (correct_intent in ('switching', 'alternative', 'complaint', 'neutral', 'not_about_rival')),
  summary text not null check (char_length(summary) between 1 and 200),
  created_at timestamptz not null default now()
);
create index rival_feedback_product_idx on public.rival_feedback (product_id, created_at desc);
create index rival_feedback_competitor_idx on public.rival_feedback (competitor_id)
  where competitor_id is not null;

alter table public.rival_feedback enable row level security;
revoke all on public.rival_feedback from anon, authenticated;
grant select, delete on public.rival_feedback to authenticated;
grant all on public.rival_feedback to service_role;

create policy rival_feedback_select_own on public.rival_feedback
  for select to authenticated
  using (exists (select 1 from public.products p
                  where p.id = rival_feedback.product_id and p.owner_id = (select auth.uid())));
create policy rival_feedback_delete_own on public.rival_feedback
  for delete to authenticated
  using (exists (select 1 from public.products p
                  where p.id = rival_feedback.product_id and p.owner_id = (select auth.uid())));

-- The owner's server action calls this with the service role, after reading the card through the
-- owner's own client. The function checks the owner again and copies the label from the card.
create function public.record_rival_feedback(p_owner uuid, p_product_post_id uuid, p_correct text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card record;
begin
  if p_correct is null
     or p_correct not in ('switching', 'alternative', 'complaint', 'neutral', 'not_about_rival') then
    raise exception 'rival feedback: unknown correction' using errcode = '22023';
  end if;
  select pp.product_id, pp.competitor_id, pp.rival_summary,
         coalesce(pp.rival_intent, case when pp.switching then 'switching' else 'neutral' end) as labeled
    into v_card
    from public.product_posts pp
    join public.products pr on pr.id = pp.product_id
   where pp.id = p_product_post_id
     and pr.owner_id = p_owner
     and pp.rival_issue is not null;
  if not found then
    return false;
  end if;
  insert into public.rival_feedback
    (product_id, product_post_id, competitor_id, labeled_intent, correct_intent, summary)
  values
    (v_card.product_id, p_product_post_id, v_card.competitor_id, v_card.labeled, p_correct,
     v_card.rival_summary)
  on conflict (product_post_id) do update
    set correct_intent = excluded.correct_intent,
        created_at = now();
  delete from public.rival_feedback f
   where f.product_id = v_card.product_id
     and f.id not in (select r.id from public.rival_feedback r
                       where r.product_id = v_card.product_id
                       order by r.created_at desc, r.id desc limit 30);
  return true;
end;
$$;
revoke all on function public.record_rival_feedback(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_rival_feedback(uuid, uuid, text) to service_role;

-- 4. The feed view carries the new labels. New columns go last; nothing else changes.
create or replace view public.feed_items with (security_invoker = true) as
select
  pp.id,
  pp.product_id,
  pp.state,
  pp.relevance,
  pp.category,
  pp.reason,
  pp.created_at,
  pp.highlight_start,
  pp.highlight_end,
  pp.competitor_id,
  pp.tool_mentioned,
  pp.switching,
  pp.rival_issue,
  pp.rival_sentiment,
  p.source,
  p.url,
  p.excerpt,
  p.posted_at,
  p.community,
  pp.rival_intent,
  pp.rival_intent_score,
  pp.rival_summary
from public.product_posts pp
join public.posts p on p.id = pp.post_id;

-- 5. Switch alerts: opt-in, off by default.
alter table public.products add column switch_alerts boolean not null default false;
grant update (switch_alerts) on public.products to authenticated;
