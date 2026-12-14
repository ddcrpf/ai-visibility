-- Estimated provider cost from recorded attempt usage, provider-billed daily totals, and their reconciliation.
-- Cost alerts are evaluated by the reconciliation command, not on the worker tick, so the claim path is unchanged.

-- Versioned prices. For an attempt, the row with the latest effective_from on or before its UTC day applies; within
-- that date the smallest prompt tier (prompt_tokens_up_to, null = unbounded) that covers its input tokens is used.
create table app_private.provider_prices (
  connector_id text not null check (length(connector_id) between 1 and 120),
  model text not null check (length(model) between 1 and 200),
  effective_from date not null,
  prompt_tokens_up_to integer check (prompt_tokens_up_to is null or prompt_tokens_up_to > 0),
  input_usd_per_mtok numeric not null check (input_usd_per_mtok >= 0),
  output_usd_per_mtok numeric not null check (output_usd_per_mtok >= 0),
  search_usd_per_call numeric not null check (search_usd_per_call >= 0),
  source_url text not null check (source_url like 'https://%')
);
create unique index provider_prices_key on app_private.provider_prices
  (connector_id, model, effective_from, coalesce(prompt_tokens_up_to, 2147483647));

-- Published standard prices checked 2026-11-01. OpenAI's non-preview web_search on gpt-4.1-mini bills a fixed 8,000
-- input-token block per call, which the Responses API already reports inside usage.input_tokens.
insert into app_private.provider_prices
  (connector_id, model, effective_from, prompt_tokens_up_to, input_usd_per_mtok, output_usd_per_mtok, search_usd_per_call, source_url)
values
  ('openai-web-search', 'gpt-4.1-mini', '2026-11-01', null, 0.40, 1.60, 0.01, 'https://developers.openai.com/api/docs/pricing'),
  ('anthropic-web-search', 'claude-haiku-5-5', '2026-11-01', 100000, 0.10, 0.50, 0.01, 'https://platform.claude.com/docs/en/about-claude/pricing'),
  ('anthropic-web-search', 'claude-haiku-5-5', '2026-11-01', null, 0.50, 2.50, 0.01, 'https://platform.claude.com/docs/en/about-claude/pricing');

-- Provider-billed USD per connector and UTC day, as last fetched from the provider's cost API.
create table app_private.billed_provider_costs (
  connector_id text not null check (connector_id in ('openai-web-search', 'anthropic-web-search')),
  day date not null,
  billed_usd numeric not null check (billed_usd >= 0),
  source text not null check (source in ('openai-costs-api', 'anthropic-cost-report')),
  fetched_at timestamptz not null default clock_timestamp(),
  primary key (connector_id, day),
  check ((connector_id = 'openai-web-search') = (source = 'openai-costs-api'))
);

revoke all on app_private.provider_prices, app_private.billed_provider_costs from public, anon, authenticated, service_role;

alter table app_private.operational_alerts drop constraint operational_alerts_kind_check;
alter table app_private.operational_alerts add constraint operational_alerts_kind_check
  check (kind in ('quota-warning','quota-blocked','connector-failing','run-stalled','price-missing','cost-drift'));

-- Malformed or negative usage counts contribute zero, matching organization_request_usage.
create function app_private.usage_count(p_usage jsonb, p_key text)
returns bigint language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_usage->p_key)='number'
    then least(greatest(trunc((p_usage->>p_key)::numeric),0),1000000000)::bigint else 0 end
$$;

-- USD for one attempt, or null when no price covers its connector, model, day and prompt size.
create function app_private.attempt_cost_usd(p_connector_id text, p_model text, p_at timestamptz, p_usage jsonb)
returns numeric language sql stable security definer set search_path = '' as $$
  select (app_private.usage_count(p_usage,'inputTokens')*p.input_usd_per_mtok
      + app_private.usage_count(p_usage,'outputTokens')*p.output_usd_per_mtok)/1000000
    + app_private.usage_count(p_usage,'searchCalls')*p.search_usd_per_call
  from app_private.provider_prices p
  where p.connector_id=p_connector_id and p.model=p_model
    and p.effective_from=(select max(x.effective_from) from app_private.provider_prices x
      where x.connector_id=p_connector_id and x.model=p_model and x.effective_from<=(p_at at time zone 'UTC')::date)
    and coalesce(p.prompt_tokens_up_to,2147483647)>=app_private.usage_count(p_usage,'inputTokens')
  order by coalesce(p.prompt_tokens_up_to,2147483647)
  limit 1
$$;

create function app_private.assert_cost_window(p_from date, p_to date)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 30 then
    raise exception 'Cost window must be 1 to 31 days' using errcode='22023';
  end if;
end;
$$;

-- Every attempt that sent at least one provider request counts, failed and retried attempts included.
create function app_private.estimated_provider_costs(p_from date, p_to date)
returns table(connector_id text, day date, estimated_usd numeric, attempts integer, unpriced_attempts integer, unpriced_models jsonb)
language sql stable security definer set search_path = '' as $$
  select c.connector_id, c.day, coalesce(round(sum(c.cost),6),0), count(*)::integer, count(*) filter (where c.cost is null)::integer,
    coalesce(jsonb_agg(distinct coalesce(c.model,'unknown')) filter (where c.cost is null),'[]'::jsonb)
  from (
    select coalesce(a.provenance->>'connectorId', t.provider_key) connector_id, a.provenance->>'model' model,
      (a.recorded_at at time zone 'UTC')::date as day,
      app_private.attempt_cost_usd(coalesce(a.provenance->>'connectorId', t.provider_key), a.provenance->>'model', a.recorded_at, a.usage) cost
    from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
    where a.recorded_at>=(p_from::timestamp at time zone 'UTC') and a.recorded_at<((p_to+1)::timestamp at time zone 'UTC')
      and app_private.usage_count(a.usage,'requests')>0
  ) c
  group by c.connector_id, c.day
$$;

create function app_private.record_billed_provider_cost(p_connector_id text, p_day date, p_billed_usd numeric, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_day is null or p_day > (clock_timestamp() at time zone 'UTC')::date then
    raise exception 'Billed day must not be in the future' using errcode='22023';
  end if;
  insert into app_private.billed_provider_costs(connector_id, day, billed_usd, source)
  values (p_connector_id, p_day, p_billed_usd, p_source)
  on conflict (connector_id, day) do update
    set billed_usd=excluded.billed_usd, source=excluded.source, fetched_at=clock_timestamp();
end;
$$;

create function app_private.provider_cost_reconciliation(p_from date, p_to date)
returns table(connector_id text, day date, estimated_usd numeric, billed_usd numeric, drift_ratio numeric,
  attempts integer, unpriced_attempts integer, unpriced_models jsonb)
language sql stable security definer set search_path = '' as $$
  select coalesce(e.connector_id,b.connector_id), coalesce(e.day,b.day), coalesce(e.estimated_usd,0), b.billed_usd,
    case when b.billed_usd>0 then round(abs(b.billed_usd-coalesce(e.estimated_usd,0))/b.billed_usd,4) end,
    coalesce(e.attempts,0), coalesce(e.unpriced_attempts,0), coalesce(e.unpriced_models,'[]'::jsonb)
  from app_private.estimated_provider_costs(p_from,p_to) e
  full join (select * from app_private.billed_provider_costs x where x.day between p_from and p_to) b
    on b.connector_id=e.connector_id and b.day=e.day
$$;

-- Drift: billed at least $1 and |billed - estimated| above 10% of billed. Alerts for a connector resolve when the
-- evaluated window no longer shows the condition for it. The window is at most 31 days, so recomputing it is cheap.
create function app_private.evaluate_cost_alerts(p_from date, p_to date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update app_private.operational_alerts al set resolved_at=clock_timestamp()
  where al.kind='price-missing' and al.resolved_at is null and not exists(
    select 1 from app_private.provider_cost_reconciliation(p_from,p_to) r where r.connector_id=al.connector_id and r.unpriced_attempts>0);
  perform app_private.upsert_operational_alert('price-missing', null, u.connector_id, jsonb_build_object(
      'unpricedAttempts', u.unpriced, 'models', u.models, 'from', p_from, 'to', p_to))
  from (
    select r.connector_id, sum(r.unpriced_attempts) unpriced,
      (select jsonb_agg(distinct m) from app_private.provider_cost_reconciliation(p_from,p_to) x,
        jsonb_array_elements_text(x.unpriced_models) m where x.connector_id=r.connector_id) models
    from app_private.provider_cost_reconciliation(p_from,p_to) r where r.unpriced_attempts>0 group by r.connector_id
  ) u;

  update app_private.operational_alerts al set resolved_at=clock_timestamp()
  where al.kind='cost-drift' and al.resolved_at is null and not exists(
    select 1 from app_private.provider_cost_reconciliation(p_from,p_to) r
    where r.connector_id=al.connector_id and r.billed_usd>=1 and r.drift_ratio>0.10);
  perform app_private.upsert_operational_alert('cost-drift', null, r.connector_id, jsonb_build_object('days', jsonb_agg(
      jsonb_build_object('day', r.day, 'estimatedUsd', round(r.estimated_usd,4), 'billedUsd', r.billed_usd, 'driftRatio', r.drift_ratio)
      order by r.day)))
  from app_private.provider_cost_reconciliation(p_from,p_to) r
  where r.billed_usd>=1 and r.drift_ratio>0.10 group by r.connector_id;
end;
$$;

-- The caller records fetched billed totals first; this evaluates cost alerts and returns the comparison.
create function app_private.reconcile_provider_costs(p_from date, p_to date)
returns table(connector_id text, day date, estimated_usd numeric, billed_usd numeric, drift_ratio numeric,
  attempts integer, unpriced_attempts integer, unpriced_models jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.assert_cost_window(p_from, p_to);
  perform app_private.evaluate_cost_alerts(p_from, p_to);
  return query select * from app_private.provider_cost_reconciliation(p_from, p_to) r order by r.connector_id, r.day;
end;
$$;

revoke all on function app_private.usage_count(jsonb,text), app_private.attempt_cost_usd(text,text,timestamptz,jsonb),
  app_private.assert_cost_window(date,date), app_private.estimated_provider_costs(date,date),
  app_private.record_billed_provider_cost(text,date,numeric,text), app_private.provider_cost_reconciliation(date,date),
  app_private.evaluate_cost_alerts(date,date), app_private.reconcile_provider_costs(date,date)
  from public, anon, authenticated, service_role;

create function public.record_billed_provider_cost(p_connector_id text, p_day date, p_billed_usd numeric, p_source text)
returns void language sql security definer set search_path = '' as $$
  select app_private.record_billed_provider_cost(p_connector_id, p_day, p_billed_usd, p_source)
$$;
-- Days are returned as YYYY-MM-DD text so client drivers cannot shift them into a local time zone.
create function public.reconcile_provider_costs(p_from date, p_to date)
returns table(connector_id text, day text, estimated_usd numeric, billed_usd numeric, drift_ratio numeric,
  attempts integer, unpriced_attempts integer, unpriced_models jsonb)
language sql security definer set search_path = '' as $$
  select r.connector_id, to_char(r.day,'YYYY-MM-DD'), r.estimated_usd, r.billed_usd, r.drift_ratio,
    r.attempts, r.unpriced_attempts, r.unpriced_models
  from app_private.reconcile_provider_costs(p_from, p_to) r
$$;
revoke all on function public.record_billed_provider_cost(text,date,numeric,text), public.reconcile_provider_costs(date,date)
  from public, anon, authenticated;
grant execute on function public.record_billed_provider_cost(text,date,numeric,text), public.reconcile_provider_costs(date,date)
  to service_role;
