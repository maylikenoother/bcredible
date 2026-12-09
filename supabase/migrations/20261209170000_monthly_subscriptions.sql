-- Monthly subscriptions: one session, up to two sessions, or unlimited per billing period.
-- Run this in the Supabase SQL editor after 20261202200000_session_packs_and_referral.sql.
-- Existing session_packs rows are left in place. New access is read from subscriptions.

update public.plans
   set active = false
 where code in ('starter_monthly', 'ready_monthly');

insert into public.plans (code, name, description, amount_pence, currency, interval, mock_quota, practice_unlimited, stripe_price_env, active)
values
  ('one_session', 'One session', '1 practice session each month, with feedback and a PDF report.', 999, 'gbp', 'month', 1, false, 'STRIPE_PRICE_SINGLE', true),
  ('two_sessions', 'Up to 2 sessions', 'Up to 2 practice sessions each month.', 1699, 'gbp', 'month', 2, false, 'STRIPE_PRICE_TWO', true),
  ('unlimited', 'Unlimited', 'Unlimited practice sessions each month.', 2999, 'gbp', 'month', null, true, 'STRIPE_PRICE_UNLIMITED', true)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  amount_pence = excluded.amount_pence,
  currency = excluded.currency,
  interval = excluded.interval,
  mock_quota = excluded.mock_quota,
  practice_unlimited = excluded.practice_unlimited,
  stripe_price_env = excluded.stripe_price_env,
  active = excluded.active;

alter table public.subscriptions
  add column if not exists current_period_start timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists session_allowance integer,
  add column if not exists sessions_used integer not null default 0,
  add column if not exists provider_event_created timestamptz;

do $$ begin
  alter table public.subscriptions
    add constraint subscriptions_sessions_used_check check (sessions_used >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.subscriptions
    add constraint subscriptions_session_allowance_check check (session_allowance is null or session_allowance >= 0);
exception when duplicate_object then null;
end $$;

update public.subscriptions
   set session_allowance = mock_quota
 where session_allowance is null
   and mock_quota is not null;

update public.subscriptions
   set sessions_used = greatest(0, mock_quota - coalesce(mocks_remaining, mock_quota))
 where mock_quota is not null
   and sessions_used = 0
   and mocks_remaining is not null;

-- One open subscription per person. Canceled rows can remain until the period ends.
drop index if exists public.subscriptions_one_open;
create unique index subscriptions_one_open
  on public.subscriptions (user_id)
  where status in ('active', 'trialing', 'past_due');

-- Stripe customer linked to the Clerk user. Students can read their row. They cannot write it.
create table if not exists public.billing_customers (
  user_id text primary key references public.profiles (id) on delete cascade,
  provider text not null,
  provider_customer_id text not null unique,
  created_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;

drop policy if exists billing_customers_select on public.billing_customers;
create policy billing_customers_select on public.billing_customers
for select to authenticated
using (user_id = public.current_user_id() or public.is_admin());

grant select on public.billing_customers to authenticated;

-- Writes the subscription without wiping sessions already used in this period.
create or replace function public.save_subscription(
  p_user_id text,
  p_customer_id text,
  p_subscription_id text,
  p_plan_code text,
  p_status text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_allowance integer,
  p_set_allowance boolean,
  p_reset_usage boolean,
  p_event_created timestamptz
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.subscriptions%rowtype;
  used_value integer;
  allowance_value integer;
  start_value timestamptz;
  end_value timestamptz;
  remaining_value integer;
begin
  if p_user_id is null or p_subscription_id is null or p_status is null then
    raise exception 'subscription is incomplete';
  end if;

  if p_status not in ('incomplete', 'trialing', 'active', 'past_due', 'canceled', 'unpaid') then
    raise exception 'unknown subscription status';
  end if;

  select * into rec
  from public.subscriptions
  where provider_subscription_id = p_subscription_id
  for update;

  if found
     and rec.provider_event_created is not null
     and p_event_created is not null
     and p_event_created < rec.provider_event_created then
    if p_reset_usage
       and p_period_start is not null
       and (rec.current_period_start is null or p_period_start > rec.current_period_start) then
      allowance_value := case when p_set_allowance then p_allowance else rec.session_allowance end;
      remaining_value := case
        when allowance_value is null then null
        else greatest(0, allowance_value)
      end;
      update public.subscriptions
         set current_period_start = p_period_start,
             current_period_end = coalesce(p_period_end, current_period_end),
             session_allowance = allowance_value,
             sessions_used = 0,
             mock_quota = allowance_value,
             mocks_remaining = remaining_value,
             plan_code = coalesce(p_plan_code, plan_code),
             status = case when status = 'canceled' then status else 'active'::public.subscription_status end,
             provider_customer_id = coalesce(p_customer_id, provider_customer_id)
       where id = rec.id;
    end if;
    return;
  end if;

  if found then
    used_value := case when p_reset_usage then 0 else rec.sessions_used end;
    allowance_value := case when p_set_allowance then p_allowance else rec.session_allowance end;
    start_value := coalesce(p_period_start, rec.current_period_start);
    end_value := coalesce(p_period_end, rec.current_period_end);
  else
    used_value := 0;
    allowance_value := p_allowance;
    start_value := p_period_start;
    end_value := p_period_end;
  end if;

  remaining_value := case
    when allowance_value is null then null
    else greatest(0, allowance_value - used_value)
  end;

  if found then
    update public.subscriptions
       set user_id = p_user_id,
           provider_customer_id = coalesce(p_customer_id, provider_customer_id),
           plan_code = coalesce(p_plan_code, plan_code),
           status = p_status::public.subscription_status,
           current_period_start = start_value,
           current_period_end = end_value,
           cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
           session_allowance = allowance_value,
           sessions_used = used_value,
           mock_quota = allowance_value,
           mocks_remaining = remaining_value,
           provider_event_created = coalesce(p_event_created, provider_event_created)
     where id = rec.id;
  else
    insert into public.subscriptions (
      user_id, provider, provider_customer_id, provider_subscription_id, plan_code, status,
      current_period_start, current_period_end, cancel_at_period_end,
      session_allowance, sessions_used, mock_quota, mocks_remaining, provider_event_created
    ) values (
      p_user_id, 'stripe', p_customer_id, p_subscription_id, p_plan_code, p_status::public.subscription_status,
      start_value, end_value, coalesce(p_cancel_at_period_end, false),
      allowance_value, used_value, allowance_value, remaining_value, p_event_created
    );
  end if;
end;
$$;

-- Use one session from the subscription whose paid period is still open.
-- A null allowance is unlimited: the use is counted, and the session is still allowed.
create or replace function public.consume_mock_credit(p_user_id text)
returns table (subscription_id uuid, mocks_remaining integer, unlimited boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.subscriptions%rowtype;
begin
  select * into rec
  from public.subscriptions s
  where s.user_id = p_user_id
    and s.status in ('active', 'trialing', 'past_due', 'canceled', 'unpaid')
    and s.current_period_end is not null
    and s.current_period_end > now()
  order by
    case s.status
      when 'active' then 0
      when 'trialing' then 1
      when 'past_due' then 2
      when 'canceled' then 3
      else 4
    end,
    s.current_period_end desc
  limit 1
  for update;

  if not found then
    return;
  end if;

  if rec.session_allowance is null then
    update public.subscriptions
       set sessions_used = sessions_used + 1,
           mock_quota = null,
           mocks_remaining = null
     where id = rec.id;
    subscription_id := rec.id;
    mocks_remaining := null;
    unlimited := true;
    return next;
    return;
  end if;

  if rec.sessions_used >= rec.session_allowance then
    return;
  end if;

  update public.subscriptions
     set sessions_used = rec.sessions_used + 1,
         mock_quota = rec.session_allowance,
         mocks_remaining = rec.session_allowance - (rec.sessions_used + 1)
   where id = rec.id;

  subscription_id := rec.id;
  mocks_remaining := rec.session_allowance - (rec.sessions_used + 1);
  unlimited := false;
  return next;
end;
$$;

create or replace function public.refund_mock_credit(p_user_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.subscriptions%rowtype;
begin
  select * into rec
  from public.subscriptions s
  where s.user_id = p_user_id
    and s.sessions_used > 0
    and s.status in ('active', 'trialing', 'past_due', 'canceled', 'unpaid')
    and s.current_period_end is not null
    and s.current_period_end > now()
  order by
    case s.status
      when 'active' then 0
      when 'trialing' then 1
      when 'past_due' then 2
      when 'canceled' then 3
      else 4
    end,
    s.updated_at desc
  limit 1
  for update;

  if not found then
    return;
  end if;

  update public.subscriptions
     set sessions_used = rec.sessions_used - 1,
         mocks_remaining = case
           when rec.session_allowance is null then null
           else rec.session_allowance - (rec.sessions_used - 1)
         end
   where id = rec.id;
end;
$$;

revoke all on function public.save_subscription(text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.consume_mock_credit(text) from public, anon, authenticated;
revoke all on function public.refund_mock_credit(text) from public, anon, authenticated;
grant execute on function public.save_subscription(text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, boolean, timestamptz) to service_role;
grant execute on function public.consume_mock_credit(text) to service_role;
grant execute on function public.refund_mock_credit(text) to service_role;
