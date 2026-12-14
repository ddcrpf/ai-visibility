-- Fill every free slot the caps allow. The previous claim ranked all eligible tasks globally and per scope with
-- independent window functions, then kept a task only if it was inside the first p_limit global ranks AND inside
-- every per-scope rank. Tasks blocked by one cap (a run already at its run cap, a provider at its provider cap)
-- still consumed global and scope ranks, so a claim could lease nothing while slots and claimable work existed, and
-- ties on (available_at, created_at) - every task of a run shares both - ordered each window differently. This
-- version walks the eligible tasks once in a single deterministic order (available_at, created_at, id) and leases
-- each task that still fits the global, provider, tenant, run, run-budget and organization-quota limits, counting
-- the tasks it has already chosen. Same signature, filters, lock and lease semantics as 20261101090000.
create or replace function app_private.claim_measurement_tasks(p_limit integer default 20)
returns table(task_id uuid, organization_id uuid, run_id uuid, target_key text, question_id text, input jsonb, provider_key text, lease_token uuid, attempts integer, lease_expires_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_limits app_private.worker_limits%rowtype;
  v_free integer;
  v_ids uuid[] := '{}'::uuid[];
  v_providers text[] := '{}'::text[];
  v_orgs uuid[] := '{}'::uuid[];
  v_runs uuid[] := '{}'::uuid[];
  v_task record;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'Invalid task claim limit' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(771902, 0);
  select * into strict v_limits from app_private.worker_limits where singleton;
  update public.measurement_tasks t set status='failed',last_error='deadline-exhausted',lease_token=null,lease_expires_at=null
  from public.measurement_runs r where r.id=t.run_id and t.status in ('queued','leased')
    and t.deadline_at<=clock_timestamp() and (t.status<>'leased' or t.lease_expires_at<=clock_timestamp());
  select least(p_limit, v_limits.global_concurrency - count(*)::integer) into v_free
    from public.measurement_tasks a where a.status='leased' and a.lease_expires_at>clock_timestamp();

  if v_free > 0 then
    for v_task in
      with active as (
        select a.provider_key, a.organization_id, a.run_id from public.measurement_tasks a
        where a.status='leased' and a.lease_expires_at>clock_timestamp()
      ), eligible as (
        select t.id, t.provider_key, t.organization_id, t.run_id, t.available_at, t.created_at,
          (select count(*) from active x where x.provider_key=t.provider_key) provider_active,
          (select count(*) from active x where x.organization_id=t.organization_id) tenant_active,
          (select count(*) from active x where x.run_id=t.run_id) run_active,
          r.dispatch_budget-(select coalesce(sum(x.attempts),0) from public.measurement_tasks x where x.run_id=r.id) remaining_budget
        from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id and r.organization_id=t.organization_id
        where t.status='queued' and t.available_at<=clock_timestamp() and t.deadline_at>clock_timestamp()
          and r.cancel_requested_at is null and r.status in ('queued','discovering','running')
          and t.attempts<least(t.max_attempts,v_limits.max_attempts)
      ), quota as (
        -- Usage already includes active leases.
        select q.organization_id, s.daily_limit-s.daily_used daily_left, s.monthly_limit-s.monthly_used monthly_left
        from (select distinct e.organization_id from eligible e) q cross join lateral app_private.organization_quota_state(q.organization_id) s
      )
      select e.*, q.daily_left, q.monthly_left from eligible e join quota q on q.organization_id=e.organization_id
      order by e.available_at, e.created_at, e.id
    loop
      exit when cardinality(v_ids) >= v_free;
      continue when v_task.provider_active + (select count(*) from unnest(v_providers) p where p=v_task.provider_key) >= v_limits.provider_concurrency;
      continue when v_task.tenant_active + (select count(*) from unnest(v_orgs) o where o=v_task.organization_id) >= v_limits.tenant_concurrency;
      continue when v_task.run_active + (select count(*) from unnest(v_runs) x where x=v_task.run_id) >= v_limits.run_concurrency;
      continue when (select count(*) from unnest(v_runs) x where x=v_task.run_id) >= v_task.remaining_budget;
      continue when (select count(*) from unnest(v_orgs) o where o=v_task.organization_id) >= least(v_task.daily_left, v_task.monthly_left);
      v_ids := v_ids || v_task.id;
      v_providers := v_providers || v_task.provider_key;
      v_orgs := v_orgs || v_task.organization_id;
      v_runs := v_runs || v_task.run_id;
    end loop;
  end if;

  return query
  update public.measurement_tasks t set status='leased',attempts=t.attempts+1,lease_token=gen_random_uuid(),
    lease_expires_at=clock_timestamp()+make_interval(secs=>v_limits.lease_seconds)
  where t.id = any(v_ids)
  returning t.id,t.organization_id,t.run_id,t.target_key,t.question_id,t.input,t.provider_key,t.lease_token,t.attempts,t.lease_expires_at,t.created_at;
end;
$$;
