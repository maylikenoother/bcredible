-- Bcredible: one-off practice packs and the referral fields on the student profile.
-- Run this in the Supabase SQL editor after the three earlier migrations.

-- Referral: who referred the student, and the name of the university, agency or organisation.
alter table public.student_profiles add column if not exists referral_source text;
alter table public.student_profiles add column if not exists referral_name text;
alter table public.student_profiles drop constraint if exists student_profiles_referral_source_check;
alter table public.student_profiles
  add constraint student_profiles_referral_source_check
  check (referral_source is null or referral_source in ('agent', 'university', 'other_organisation'));

-- Practice packs. One row per paid Stripe checkout. A session is one full interview (mock or practice).
create table if not exists public.session_packs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles (id) on delete cascade,
  provider text not null,
  provider_checkout_id text not null unique,
  plan_code text not null,
  sessions_total int not null check (sessions_total > 0),
  sessions_remaining int not null check (sessions_remaining >= 0 and sessions_remaining <= sessions_total),
  created_at timestamptz not null default now()
);

alter table public.session_packs enable row level security;

drop policy if exists session_packs_select on public.session_packs;
create policy session_packs_select on public.session_packs
for select to authenticated
using (user_id = public.current_user_id() or public.is_admin());

grant select on public.session_packs to authenticated;

-- Use one session from the oldest pack that still has sessions left.
create or replace function public.consume_session_credit(p_user_id text)
returns table (pack_id uuid, sessions_remaining integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.session_packs%rowtype;
begin
  select * into rec
  from public.session_packs p
  where p.user_id = p_user_id
    and p.sessions_remaining > 0
  order by p.created_at asc
  limit 1
  for update;

  if not found then
    return;
  end if;

  update public.session_packs
     set sessions_remaining = rec.sessions_remaining - 1
   where id = rec.id;

  pack_id := rec.id;
  sessions_remaining := rec.sessions_remaining - 1;
  return next;
end;
$$;

-- Give one session back, to the oldest pack that has been used. Used when an interview fails to
-- start or is abandoned before any answer was saved.
create or replace function public.refund_session_credit(p_user_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  select p.id into target
  from public.session_packs p
  where p.user_id = p_user_id
    and p.sessions_remaining < p.sessions_total
  order by p.created_at asc
  limit 1
  for update;

  if target is not null then
    update public.session_packs
       set sessions_remaining = sessions_remaining + 1
     where id = target;
  end if;
end;
$$;

revoke all on function public.consume_session_credit(text) from public, anon, authenticated;
revoke all on function public.refund_session_credit(text) from public, anon, authenticated;
grant execute on function public.consume_session_credit(text) to service_role;
grant execute on function public.refund_session_credit(text) to service_role;
