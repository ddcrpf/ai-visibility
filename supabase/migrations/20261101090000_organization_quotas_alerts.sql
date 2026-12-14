-- Per-organization request quotas on the durable claim path, visible closing of over-quota work, and
-- deduplicated operational alerts. Claim and reconcile keep their M2/N1 semantics; only the quota predicate
-- (claim) and the quota terminalization step (reconcile) are added.
create table app_private.quota_policy (
  singleton boolean primary key default true check (singleton),
  daily_requests integer not null default 200 check (daily_requests > 0),
  monthly_requests integer not null default 2000 check (monthly_requests > 0),
  warn_ratio numeric not null default 0.8 check (warn_ratio > 0 and warn_ratio <= 1)
);
insert into app_private.quota_policy(singleton) values (true);

create table app_private.organization_quota_overrides (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  daily_requests integer check (daily_requests is null or daily_requests > 0),
  monthly_requests integer check (monthly_requests is null or monthly_requests > 0)
);

create table app_private.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('quota-warning','quota-blocked','connector-failing','run-stalled')),
  organization_id uuid references public.organizations(id) on delete cascade,
  connector_id text,
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail)='object'),
  occurrences integer not null default 1 check (occurrences > 0),
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create unique index operational_alerts_open_key on app_private.operational_alerts
  (kind, coalesce(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), coalesce(connector_id,'')) where resolved_at is null;

revoke all on app_private.quota_policy, app_private.organization_quota_overrides, app_private.operational_alerts
  from public, anon, authenticated, service_role;

-- Recorded provider requests (failed attempts included) since p_since plus one per unexpired lease.
-- Malformed or negative request counts contribute zero rather than breaking the claim path.
create function app_private.organization_request_usage(p_organization_id uuid, p_since timestamptz)
returns integer language sql security definer set search_path = '' as $$
  select least(2147483647,
    coalesce((select sum(case when jsonb_typeof(a.usage->'requests')='number'
        then least(greatest(trunc((a.usage->>'requests')::numeric),0),1000000) else 0 end)
      from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
      where t.organization_id=p_organization_id and a.recorded_at>=p_since),0)
    + (select count(*) from public.measurement_tasks t
      where t.organization_id=p_organization_id and t.status='leased' and t.lease_expires_at>clock_timestamp()))::integer
$$;

-- Effective limits (override, else policy) and usage since the UTC day and month start.
create function app_private.organization_quota_state(p_organization_id uuid)
returns table(daily_limit integer, monthly_limit integer, warn_ratio numeric, daily_used integer, monthly_used integer)
language sql security definer set search_path = '' as $$
  select coalesce(o.daily_requests,p.daily_requests), coalesce(o.monthly_requests,p.monthly_requests), p.warn_ratio,
    app_private.organization_request_usage(p_organization_id, date_trunc('day', clock_timestamp() at time zone 'UTC') at time zone 'UTC'),
    app_private.organization_request_usage(p_organization_id, date_trunc('month', clock_timestamp() at time zone 'UTC') at time zone 'UTC')
  from app_private.quota_policy p
  left join app_private.organization_quota_overrides o on o.organization_id=p_organization_id
  where p.singleton
$$;

revoke all on function app_private.organization_request_usage(uuid,timestamptz), app_private.organization_quota_state(uuid)
  from public, anon, authenticated, service_role;

create or replace function app_private.claim_measurement_tasks(p_limit integer default 20)
returns table(task_id uuid, organization_id uuid, run_id uuid, target_key text, question_id text, input jsonb, provider_key text, lease_token uuid, attempts integer, lease_expires_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_limits app_private.worker_limits%rowtype;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'Invalid task claim limit' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(771902, 0);
  select * into strict v_limits from app_private.worker_limits where singleton;
  update public.measurement_tasks t set status='failed',last_error='deadline-exhausted',lease_token=null,lease_expires_at=null
  from public.measurement_runs r where r.id=t.run_id and t.status in ('queued','leased')
    and t.deadline_at<=clock_timestamp() and (t.status<>'leased' or t.lease_expires_at<=clock_timestamp());
  return query
  with counts as (
    select count(*)::integer active_global from public.measurement_tasks a where a.status='leased' and a.lease_expires_at>clock_timestamp()
  ), eligible as (
    select t.id,t.provider_key,t.organization_id,t.run_id,t.available_at,t.created_at,
      row_number() over(order by t.available_at,t.created_at) global_rank,
      row_number() over(partition by t.provider_key order by t.available_at,t.created_at) provider_rank,
      row_number() over(partition by t.organization_id order by t.available_at,t.created_at) tenant_rank,
      row_number() over(partition by t.run_id order by t.available_at,t.created_at) run_rank,
      row_number() over(partition by t.run_id order by t.available_at,t.created_at) budget_rank,
      (select count(*) from public.measurement_tasks x where x.status='leased' and x.lease_expires_at>clock_timestamp() and x.provider_key=t.provider_key) provider_active,
      (select count(*) from public.measurement_tasks x where x.status='leased' and x.lease_expires_at>clock_timestamp() and x.organization_id=t.organization_id) tenant_active,
      (select count(*) from public.measurement_tasks x where x.status='leased' and x.lease_expires_at>clock_timestamp() and x.run_id=t.run_id) run_active,
      r.dispatch_budget-(select coalesce(sum(x.attempts),0) from public.measurement_tasks x where x.run_id=r.id) remaining_budget
    from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id and r.organization_id=t.organization_id cross join counts c
    where t.status='queued' and t.available_at<=clock_timestamp() and t.deadline_at>clock_timestamp()
      and r.cancel_requested_at is null and r.status in ('queued','discovering','running')
      and t.attempts<least(t.max_attempts,v_limits.max_attempts) and c.active_global<v_limits.global_concurrency
  ), quota as (
    select q.organization_id,s.daily_limit,s.monthly_limit,s.daily_used,s.monthly_used
    from (select distinct e.organization_id from eligible e) q cross join lateral app_private.organization_quota_state(q.organization_id) s
  ), candidates as (
    select e.id from eligible e join quota q on q.organization_id=e.organization_id,counts c
    where e.budget_rank<=e.remaining_budget
      and e.global_rank<=least(p_limit,v_limits.global_concurrency-c.active_global)
      and e.provider_active+e.provider_rank<=v_limits.provider_concurrency
      and e.tenant_active+e.tenant_rank<=v_limits.tenant_concurrency
      and e.run_active+e.run_rank<=v_limits.run_concurrency
      -- tenant_rank counts this organization's earlier candidates in the batch; usage already includes active leases.
      and q.daily_used+e.tenant_rank<=q.daily_limit
      and q.monthly_used+e.tenant_rank<=q.monthly_limit
    order by e.available_at,e.created_at
  ), claimed as (
    update public.measurement_tasks t set status='leased',attempts=t.attempts+1,lease_token=gen_random_uuid(),
      lease_expires_at=clock_timestamp()+make_interval(secs=>v_limits.lease_seconds)
    from candidates c where t.id=c.id
    returning t.id,t.organization_id,t.run_id,t.target_key,t.question_id,t.input,t.provider_key,t.lease_token,t.attempts,t.lease_expires_at,t.created_at
  ) select * from claimed;
end;
$$;

create or replace function app_private.reconcile_measurement_work(p_limit integer default 100)
returns table(recovered_tasks integer,recovered_outbox integer,terminal_tasks integer,stalled_runs integer)
language plpgsql security definer set search_path = '' as $$
declare v_task integer; v_outbox integer; v_terminal integer; v_stalled integer;
begin
  if p_limit is null or p_limit<1 or p_limit>1000 then raise exception 'Invalid reconciliation limit' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(771902,0);
  update public.measurement_tasks t set status='failed',last_error='deadline-exhausted'
    where t.id in (select c.id from public.measurement_tasks c where c.status='queued' and c.deadline_at<=clock_timestamp() order by c.deadline_at limit p_limit);
  update public.measurement_tasks t set status='failed',last_error='run-budget-exhausted'
    where t.id in (select c.id from public.measurement_tasks c join public.measurement_runs r on r.id=c.run_id
      where c.status='queued' and (select coalesce(sum(x.attempts),0) from public.measurement_tasks x where x.run_id=r.id)>=r.dispatch_budget order by c.created_at limit p_limit);
  with expired as (
    select t.id,t.run_id from public.measurement_tasks t where t.status='leased' and t.lease_expires_at<=clock_timestamp()
    order by t.lease_expires_at for update skip locked limit p_limit
  ) update public.measurement_tasks t set status=case
      when r.cancel_requested_at is not null then 'cancelled'
      when t.attempts>=least(t.max_attempts,(select max_attempts from app_private.worker_limits where singleton)) or t.deadline_at<=clock_timestamp() then 'failed' else 'queued' end,
    lease_token=null,lease_expires_at=null,available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(t.attempts-1,0)))::integer)),
    last_error=case when r.cancel_requested_at is not null then 'cancelled-in-flight-lease-expired' else 'worker-lease-expired' end
  from expired e join public.measurement_runs r on r.id=e.run_id where t.id=e.id;
  get diagnostics v_task=row_count;
  with expired as (select o.id from app_private.outbox_events o where o.status='leased' and o.lease_expires_at<=clock_timestamp() order by o.lease_expires_at for update skip locked limit p_limit)
  update app_private.outbox_events o set status=case when o.attempts>=least(o.max_attempts,(select outbox_max_attempts from app_private.worker_limits where singleton)) then 'failed' else 'pending' end,
    lease_token=null,lease_expires_at=null,available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(o.attempts-1,0)))::integer))
  from expired e where o.id=e.id;
  get diagnostics v_outbox=row_count;
  update public.measurement_runs r set stalled_at=coalesce(r.stalled_at,clock_timestamp()),stalled_reason='outbox delivery attempts exhausted',status='failed'
    where r.status in ('queued','discovering','running') and r.cancel_requested_at is null
      and exists(select 1 from app_private.outbox_events o where o.run_id=r.id and o.status='failed')
      and not exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status in ('leased','completed'));
  get diagnostics v_stalled=row_count;
  update public.measurement_tasks t set status='failed',last_error='outbox-delivery-exhausted'
    from public.measurement_runs r where r.id=t.run_id and r.stalled_reason='outbox delivery attempts exhausted' and t.status='queued';
  -- Queued work of an organization at or over a request limit fails visibly; its runs record the reason
  -- here and are closed by the run-closing update below.
  with exhausted as (
    select q.organization_id from (select distinct c.organization_id from public.measurement_tasks c where c.status='queued') q
    cross join lateral app_private.organization_quota_state(q.organization_id) s
    where s.daily_used>=s.daily_limit or s.monthly_used>=s.monthly_limit
  ), doomed as (
    select c.id,c.run_id from public.measurement_tasks c join exhausted x on x.organization_id=c.organization_id
    where c.status='queued' order by c.created_at limit p_limit
  ), marked as (
    update public.measurement_runs r set stalled_at=coalesce(r.stalled_at,clock_timestamp()),stalled_reason=coalesce(r.stalled_reason,'organization quota exhausted')
    where r.id in (select d.run_id from doomed d) and r.status in ('queued','discovering','running')
  ) update public.measurement_tasks t set status='failed',last_error='organization-quota-exhausted' where t.id in (select d.id from doomed d);
  update public.measurement_runs r set status=case
      when r.cancel_requested_at is not null then 'cancelled'
      when exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='completed')
        and exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='failed') then 'partial'
      when exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='completed') then 'completed'
      else 'failed' end,
    stalled_at=case when exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='failed') then coalesce(r.stalled_at,clock_timestamp()) else r.stalled_at end,
    stalled_reason=case when exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.last_error is not null) then coalesce(r.stalled_reason,'task attempts exhausted or deadline elapsed') else r.stalled_reason end
  where r.status in ('queued','discovering','running') and not exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status in ('queued','leased'))
    and (r.cancel_requested_at is not null or exists(select 1 from public.measurement_tasks t where t.run_id=r.id));
  select count(*)::integer into v_terminal from public.measurement_tasks
    where status='failed' and last_error in ('deadline-exhausted','run-budget-exhausted','outbox-delivery-exhausted','organization-quota-exhausted');
  return query select v_task,v_outbox,v_terminal,v_stalled;
end;
$$;

-- One open alert per (kind, organization, connector); a repeat sighting bumps occurrences and refreshes detail.
create function app_private.upsert_operational_alert(p_kind text, p_organization_id uuid, p_connector_id text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into app_private.operational_alerts(kind,organization_id,connector_id,detail)
  values (p_kind,p_organization_id,p_connector_id,p_detail)
  on conflict (kind,(coalesce(organization_id,'00000000-0000-0000-0000-000000000000'::uuid)),(coalesce(connector_id,''))) where resolved_at is null
  do update set occurrences=app_private.operational_alerts.occurrences+1,last_seen_at=clock_timestamp(),detail=excluded.detail
$$;

create function app_private.raise_quota_alerts()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.upsert_operational_alert(k.kind,o.id,null,jsonb_build_object(
      'daily',jsonb_build_object('used',s.daily_used,'limit',s.daily_limit),
      'monthly',jsonb_build_object('used',s.monthly_used,'limit',s.monthly_limit),'warnRatio',s.warn_ratio))
  from public.organizations o cross join lateral app_private.organization_quota_state(o.id) s
  cross join lateral (values
    ('quota-warning', s.daily_used>=s.warn_ratio*s.daily_limit or s.monthly_used>=s.warn_ratio*s.monthly_limit),
    ('quota-blocked', s.daily_used>=s.daily_limit or s.monthly_used>=s.monthly_limit)) k(kind,hit)
  where k.hit;
end;
$$;

-- A connector is failing when its last three attempt rows are all failed; its open alert resolves once its latest attempt completed.
create function app_private.evaluate_connector_alerts()
returns void language plpgsql security definer set search_path = '' as $$
begin
  update app_private.operational_alerts al set resolved_at=clock_timestamp()
  where al.kind='connector-failing' and al.resolved_at is null and al.connector_id in (
    select l.provider_key from (
      select distinct on (t.provider_key) t.provider_key,a.outcome from public.measurement_task_attempts a
      join public.measurement_tasks t on t.id=a.task_id order by t.provider_key,a.recorded_at desc,a.attempt desc
    ) l where l.outcome='completed');
  perform app_private.upsert_operational_alert('connector-failing',null,f.provider_key,
      jsonb_build_object('recentErrorCodes',f.codes,'lastAttemptAt',f.last_at))
  from (
    select r.provider_key,jsonb_agg(r.error_code order by r.recorded_at desc) codes,max(r.recorded_at) last_at
    from (select t.provider_key,a.outcome,a.error_code,a.recorded_at,
        row_number() over(partition by t.provider_key order by a.recorded_at desc,a.attempt desc) rn
      from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id) r
    where r.rn<=3 group by r.provider_key having count(*)=3 and bool_and(r.outcome='failed')
  ) f;
end;
$$;

-- Runs that stalled in the last 24 hours and are still open or closed with a reason; one open alert per organization.
create function app_private.raise_run_stalled_alerts()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.upsert_operational_alert('run-stalled',s.organization_id,null,
      jsonb_build_object('runIds',s.run_ids,'reasons',s.reasons))
  from (
    select r.organization_id,jsonb_agg(r.id order by r.stalled_at) run_ids,
      coalesce(jsonb_agg(distinct r.stalled_reason) filter (where r.stalled_reason is not null),'[]'::jsonb) reasons
    from public.measurement_runs r
    where r.stalled_at>=clock_timestamp()-interval '24 hours'
      and (r.status in ('queued','discovering','running') or r.stalled_reason is not null)
    group by r.organization_id
  ) s;
end;
$$;

create function app_private.evaluate_operational_alerts()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_open integer;
begin
  perform pg_advisory_xact_lock(771902,0);
  perform app_private.raise_quota_alerts();
  perform app_private.evaluate_connector_alerts();
  perform app_private.raise_run_stalled_alerts();
  select count(*)::integer into v_open from app_private.operational_alerts where resolved_at is null;
  return v_open;
end;
$$;

revoke all on function app_private.upsert_operational_alert(text,uuid,text,jsonb), app_private.raise_quota_alerts(),
  app_private.evaluate_connector_alerts(), app_private.raise_run_stalled_alerts() from public, anon, authenticated, service_role;
revoke all on function app_private.evaluate_operational_alerts() from public, anon, authenticated;
grant execute on function app_private.evaluate_operational_alerts() to service_role;

create function public.evaluate_operational_alerts()
returns integer language sql security definer set search_path = '' as $$ select app_private.evaluate_operational_alerts() $$;
revoke all on function public.evaluate_operational_alerts() from public, anon, authenticated;
grant execute on function public.evaluate_operational_alerts() to service_role;
