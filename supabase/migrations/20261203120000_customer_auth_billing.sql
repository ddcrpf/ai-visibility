-- Customer accounts for local sign-in, access requests, and INR subscriptions.
-- Supabase Auth users are not stored here: their id is the membership's clerk_user_id,
-- and the workspace's external id is ws_<user id>. The column names predate Supabase Auth.

create table app_private.customer_accounts (
  id uuid primary key,
  email text not null unique check (
    email = lower(email)
    and length(email) between 3 and 120
    and email like '%@%.%'
  ),
  password_hash text not null check (password_hash like 'scrypt$%'),
  created_at timestamptz not null default now()
);

revoke all on table app_private.customer_accounts from public, anon, authenticated;
grant select, insert on table app_private.customer_accounts to service_role;

create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null check (
    email = lower(email)
    and length(email) between 3 and 120
    and email like '%@%.%'
  ),
  company text not null check (length(btrim(company)) between 1 and 80),
  created_at timestamptz not null default now()
);

alter table public.access_requests enable row level security;
revoke all on table public.access_requests from public, anon, authenticated;
grant select, insert on table public.access_requests to service_role;

create table public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  plan_id text not null check (plan_id in ('starter', 'growth')),
  status text not null check (status in ('pending', 'active', 'cancelled')),
  provider text not null check (provider in ('razorpay', 'development-simulator')),
  provider_order_id text unique,
  provider_payment_id text,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index billing_subscriptions_org_idx on public.billing_subscriptions(organization_id, created_at desc);

alter table public.billing_subscriptions enable row level security;
create policy billing_subscription_read on public.billing_subscriptions for select to authenticated
  using (app_private.is_active_member(organization_id));
revoke all on table public.billing_subscriptions from public, anon, authenticated;
grant select on table public.billing_subscriptions to authenticated;
grant select, insert, update on table public.billing_subscriptions to service_role;
