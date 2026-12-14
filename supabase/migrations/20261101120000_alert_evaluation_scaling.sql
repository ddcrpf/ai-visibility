-- Alert evaluation runs every worker tick under the global advisory lock, so its cost must follow recent activity,
-- not total history. Signatures, security definer, search_path and privileges are unchanged.
-- measurement_tasks(provider_key, ...) is already indexed by measurement_tasks_provider_claim_idx.

create index measurement_task_attempts_recorded_at_idx on public.measurement_task_attempts(recorded_at);

-- Only organizations with an attempt since the UTC month start or with queued/leased work can be at or near a quota;
-- any other organization has zero usage in both windows.
create or replace function app_private.raise_quota_alerts()
returns void language plpgsql security definer set search_path = '' as $$
declare v_month_start timestamptz := date_trunc('month', clock_timestamp() at time zone 'UTC') at time zone 'UTC';
begin
  perform app_private.upsert_operational_alert(k.kind,o.organization_id,null,jsonb_build_object(
      'daily',jsonb_build_object('used',s.daily_used,'limit',s.daily_limit),
      'monthly',jsonb_build_object('used',s.monthly_used,'limit',s.monthly_limit),'warnRatio',s.warn_ratio))
  from (
    select t.organization_id from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
    where a.recorded_at>=v_month_start
    union
    select t.organization_id from public.measurement_tasks t where t.status in ('queued','leased')
  ) o cross join lateral app_private.organization_quota_state(o.organization_id) s
  cross join lateral (values
    ('quota-warning', s.daily_used>=s.warn_ratio*s.daily_limit or s.monthly_used>=s.warn_ratio*s.monthly_limit),
    ('quota-blocked', s.daily_used>=s.daily_limit or s.monthly_used>=s.monthly_limit)) k(kind,hit)
  where k.hit;
end;
$$;

-- A connector is failing when its last three attempts in the past 24 hours all failed; its open alert resolves once
-- its latest attempt in that window completed.
create or replace function app_private.evaluate_connector_alerts()
returns void language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz := clock_timestamp()-interval '24 hours';
begin
  update app_private.operational_alerts al set resolved_at=clock_timestamp()
  where al.kind='connector-failing' and al.resolved_at is null and al.connector_id in (
    select l.provider_key from (
      select distinct on (t.provider_key) t.provider_key,a.outcome from public.measurement_task_attempts a
      join public.measurement_tasks t on t.id=a.task_id where a.recorded_at>=v_since
      order by t.provider_key,a.recorded_at desc,a.attempt desc
    ) l where l.outcome='completed');
  perform app_private.upsert_operational_alert('connector-failing',null,f.provider_key,
      jsonb_build_object('recentErrorCodes',f.codes,'lastAttemptAt',f.last_at))
  from (
    select r.provider_key,jsonb_agg(r.error_code order by r.recorded_at desc) codes,max(r.recorded_at) last_at
    from (select t.provider_key,a.outcome,a.error_code,a.recorded_at,
        row_number() over(partition by t.provider_key order by a.recorded_at desc,a.attempt desc) rn
      from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
      where a.recorded_at>=v_since) r
    where r.rn<=3 group by r.provider_key having count(*)=3 and bool_and(r.outcome='failed')
  ) f;
end;
$$;

revoke all on function app_private.raise_quota_alerts(), app_private.evaluate_connector_alerts()
  from public, anon, authenticated, service_role;
