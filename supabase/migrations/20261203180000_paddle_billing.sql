-- Paddle Billing replaces Razorpay as the payment provider. Checkout opens with Paddle.js; the signed webhook is the
-- only thing that activates a subscription. Razorpay stays an allowed value only so any historical row remains valid.

alter table public.billing_subscriptions drop constraint billing_subscriptions_provider_check;
alter table public.billing_subscriptions add constraint billing_subscriptions_provider_check
  check (provider in ('paddle', 'razorpay', 'development-simulator'));

alter table public.billing_subscriptions drop constraint billing_subscriptions_status_check;
alter table public.billing_subscriptions add constraint billing_subscriptions_status_check
  check (status in ('pending', 'active', 'past_due', 'paused', 'cancelled'));

alter table public.billing_subscriptions
  add column paddle_subscription_id text unique,
  add column paddle_transaction_id text,
  add column paddle_customer_id text,
  add column last_event_at timestamptz,
  add column cancel_scheduled_at timestamptz,
  add column canceled_at timestamptz;

create index billing_subscriptions_paddle_customer_idx on public.billing_subscriptions(paddle_customer_id)
  where paddle_customer_id is not null;

-- One row per Paddle event id that was applied. The insert and the subscription update share a transaction, so a failure
-- rolls both back and Paddle's retry is processed again; a duplicate delivery finds the row and changes nothing.
create table app_private.processed_billing_events (
  event_id text primary key check (length(event_id) between 1 and 200),
  event_type text not null,
  occurred_at timestamptz not null,
  subscription_id uuid references public.billing_subscriptions(id),
  outcome text not null check (outcome in ('applied', 'ignored')),
  received_at timestamptz not null default now()
);

revoke all on table app_private.processed_billing_events from public, anon, authenticated;
grant select, insert, update on table app_private.processed_billing_events to service_role;
