-- Migration `audit_customers_early` (the founder, 13 Dec 2026: "this should be done whilst I'm
-- waiting at the start"): the Reddit search may be reserved as soon as the audit starts running,
-- not only once it is done, so the vendor's minutes of searching overlap the audit's own minute.
-- Only the status check changes: draft and failed audits are still refused, and the daily limit,
-- once-only state and everything else are as in audit_customers.

create or replace function public.reserve_ai_audit_customers(
  p_token text, p_now timestamptz, p_daily_limit integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_audit public.ai_audits%rowtype;
  v_day date := (p_now at time zone 'utc')::date;
  v_n integer;
begin
  select * into v_audit from public.ai_audits where token = p_token for update;
  if not found then return 'not_found'; end if;
  if v_audit.status not in ('running', 'done') then return 'not_ready'; end if;
  if v_audit.customers_state is not null then return 'already'; end if;
  insert into public.ai_audit_counters (day, scope, key, n) values (v_day, 'customers', '', 0)
  on conflict (day, scope, key) do nothing;
  select c.n into v_n from public.ai_audit_counters c
   where c.day = v_day and c.scope = 'customers' and c.key = '' for update;
  if v_n >= p_daily_limit then return 'limit'; end if;
  update public.ai_audit_counters set n = n + 1
   where day = v_day and scope = 'customers' and key = '';
  update public.ai_audits
     set customers_state = 'starting', customers_started_at = p_now
   where id = v_audit.id;
  return 'reserved';
end;
$$;
