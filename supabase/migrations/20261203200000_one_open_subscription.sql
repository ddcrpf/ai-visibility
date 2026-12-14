-- A workspace may have only one subscription that is still in force or mid-checkout. Cancelled rows do not count, so a
-- cancelled plan can be replaced. The application also refuses a second checkout before insert; this is the last word
-- if two requests race.
create unique index billing_subscriptions_one_open_per_org
  on public.billing_subscriptions(organization_id)
  where status in ('pending', 'active', 'past_due', 'paused');
