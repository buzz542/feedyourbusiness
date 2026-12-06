-- reply_drafts (the founder, 6 Dec 2026). D8 changed: every reply is drafted for the user, who
-- changes it into their own words and posts it themselves from their own account. FeedYourBusiness
-- never posts. Hacker News is never drafted: its guidelines ban AI-written or AI-edited comments.

-- 1. The model task for drafting replies.
alter table public.llm_usage drop constraint llm_usage_task_check;
alter table public.llm_usage add constraint llm_usage_task_check
  check (task in ('draft', 'classify', 'synthesize', 'preview', 'reply'));
alter table public.llm_reservations drop constraint llm_reservations_task_check;
alter table public.llm_reservations add constraint llm_reservations_task_check
  check (task in ('draft', 'classify', 'synthesize', 'preview', 'reply'));

-- 2. One row per suggested reply. draft_text is the model's suggestion; final_text is what the
--    user says they sent, and sent_at when. No author, handle or post text is kept here.
create table public.reply_drafts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  product_post_id uuid references public.product_posts (id) on delete set null,
  platform text not null constraint reply_drafts_platform_check
    check (platform in ('reddit', 'x', 'bluesky')),
  draft_text text not null constraint reply_drafts_draft_text_check
    check (char_length(draft_text) between 1 and 1000),
  final_text text check (char_length(final_text) between 1 and 2000),
  status text not null default 'drafted' check (status in ('drafted', 'sent')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint reply_drafts_sent_complete
    check ((status = 'sent') = (final_text is not null and sent_at is not null))
);
create index reply_drafts_cap_idx on public.reply_drafts (product_id, platform, created_at);
create index reply_drafts_card_idx on public.reply_drafts (product_post_id);

alter table public.reply_drafts enable row level security;
revoke all on public.reply_drafts from anon, authenticated;
grant select on public.reply_drafts to authenticated;
grant update (status, final_text, sent_at) on public.reply_drafts to authenticated;
grant delete on public.reply_drafts to authenticated;
grant all on public.reply_drafts to service_role;

create policy reply_drafts_select_own on public.reply_drafts
  for select to authenticated
  using (exists (select 1 from public.products p
                  where p.id = reply_drafts.product_id and p.owner_id = (select auth.uid())));
-- The owner may delete a draft they posted, once its UTC day is over. Never the same day, so
-- deleting cannot hand back the day's cap.
create policy reply_drafts_delete_own on public.reply_drafts
  for delete to authenticated
  using (status = 'sent'
         and created_at < date_trunc('day', now() at time zone 'utc') at time zone 'utc'
         and exists (select 1 from public.products p
                      where p.id = reply_drafts.product_id and p.owner_id = (select auth.uid())));
create policy reply_drafts_update_own on public.reply_drafts
  for update to authenticated
  using (exists (select 1 from public.products p
                  where p.id = reply_drafts.product_id and p.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.products p
                       where p.id = reply_drafts.product_id and p.owner_id = (select auth.uid())));

-- 3. A draft never sent goes with its card (the card goes with its post, 7 or 30 days, D4). A
--    sent one is the user's own record and stays, unlinked (the foreign key sets the link null).
create function public.reply_drafts_drop_unsent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.reply_drafts where product_post_id = old.id and status = 'drafted';
  return old;
end;
$$;
revoke all on function public.reply_drafts_drop_unsent() from public, anon, authenticated;

create trigger product_posts_drop_unsent_drafts
  before delete on public.product_posts
  for each row execute function public.reply_drafts_drop_unsent();

-- 4. The only way a draft is written: for a card, under a daily cap per product and platform (the
--    UTC day of p_now), taken under a lock on the pair so parallel requests cannot pass the cap.
--    Returns the new id, or null when the cap is reached. Server only, with the service role.
create function public.insert_reply_draft(
  p_product_post_id uuid,
  p_draft_text text,
  p_cap integer,
  p_now timestamptz
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_product uuid;
  v_platform text;
  v_day timestamptz := date_trunc('day', p_now at time zone 'utc') at time zone 'utc';
  v_count integer;
  v_id uuid;
begin
  if p_cap is null or p_cap < 1 then
    raise exception 'the draft cap must be at least 1' using errcode = 'check_violation';
  end if;
  select pp.product_id, po.source into v_product, v_platform
    from public.product_posts pp join public.posts po on po.id = pp.post_id
   where pp.id = p_product_post_id;
  if v_product is null then
    raise exception 'no such card' using errcode = 'P0002';
  end if;
  if v_platform = 'hackernews' then
    raise exception 'Hacker News is never drafted' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reply_drafts:' || v_product || ':' || v_platform, 0));
  select count(*) into v_count from public.reply_drafts
   where product_id = v_product and platform = v_platform
     and created_at >= v_day and created_at < v_day + interval '1 day';
  if v_count >= p_cap then
    return null;
  end if;

  insert into public.reply_drafts (product_id, product_post_id, platform, draft_text, created_at)
  values (v_product, p_product_post_id, v_platform, p_draft_text, p_now)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.insert_reply_draft(uuid, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.insert_reply_draft(uuid, text, integer, timestamptz) to service_role;
