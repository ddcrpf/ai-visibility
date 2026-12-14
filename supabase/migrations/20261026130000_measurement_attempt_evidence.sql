-- Durable per-attempt evidence. Every worker outcome is settled by one fenced transaction that records
-- usage/provenance, selects at most one observation per task, and applies the existing M2 task/run transition.
create table public.measurement_task_attempts (
  task_id uuid not null references public.measurement_tasks(id) on delete cascade,
  attempt integer not null check (attempt > 0),
  lease_token uuid not null,
  outcome text not null check (outcome in ('completed','failed')),
  error_code text check (error_code is null or length(error_code) between 1 and 120),
  provenance jsonb not null default '{}'::jsonb check (jsonb_typeof(provenance)='object'),
  usage jsonb not null default '{}'::jsonb check (jsonb_typeof(usage)='object'),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (task_id, attempt),
  check ((outcome='completed') = (error_code is null))
);

create table public.measurement_observations (
  task_id uuid primary key references public.measurement_tasks(id) on delete cascade,
  attempt integer not null,
  observation jsonb not null check (jsonb_typeof(observation)='object'),
  selected_at timestamptz not null default clock_timestamp(),
  foreign key (task_id, attempt) references public.measurement_task_attempts(task_id, attempt)
);

alter table public.measurement_task_attempts enable row level security;
alter table public.measurement_observations enable row level security;
revoke all on public.measurement_task_attempts, public.measurement_observations from public, anon, authenticated, service_role;
grant select on public.measurement_task_attempts, public.measurement_observations to service_role;

-- A task may only commit as completed when its selected observation exists in the same transaction.
create function app_private.require_completed_task_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status='completed' and not exists(select 1 from public.measurement_observations o where o.task_id=new.id) then
    raise exception 'Completed measurement task % has no selected observation', new.id using errcode='23514';
  end if;
  return null;
end;
$$;
revoke all on function app_private.require_completed_task_evidence() from public, anon, authenticated, service_role;
create constraint trigger measurement_task_completed_has_evidence
  after insert or update of status on public.measurement_tasks
  deferrable initially deferred for each row when (new.status='completed')
  execute function app_private.require_completed_task_evidence();

-- Authentication, policy and exhausted-budget failures are terminal; transient provider errors retain bounded retry behavior.
create or replace function app_private.fail_measurement_task(p_task_id uuid,p_lease_token uuid,p_error text,p_retry_after_seconds integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_task public.measurement_tasks%rowtype; v_cancelled timestamptz; v_rows integer; v_delay integer; v_permanent boolean;
begin
  if p_error is null or btrim(p_error)='' or length(p_error)>120 then raise exception 'Invalid task failure code' using errcode='22023'; end if;
  if p_retry_after_seconds is not null and p_retry_after_seconds not between 0 and 300 then raise exception 'Invalid retry delay' using errcode='22023'; end if;
  v_permanent := p_error in ('authentication','policy-denied','budget-exhausted','invalid-observation','connector-unavailable');
  select run_id into v_task.run_id from public.measurement_tasks where id=p_task_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  select cancel_requested_at into v_cancelled from public.measurement_runs where id=v_task.run_id for update;
  select t.* into v_task from public.measurement_tasks t where t.id=p_task_id and t.status='leased'
    and t.lease_token=p_lease_token and t.lease_expires_at>clock_timestamp() for update;
  if not found then return exists(select 1 from public.measurement_tasks where id=p_task_id and status in ('failed','cancelled') and lease_token=p_lease_token); end if;
  v_delay:=coalesce(p_retry_after_seconds,least(300,(5*power(2,greatest(v_task.attempts-1,0)))::integer));
  update public.measurement_tasks set status=case
      when v_cancelled is not null then 'cancelled'
      when v_permanent or attempts>=least(max_attempts,(select max_attempts from app_private.worker_limits where singleton)) or deadline_at<=clock_timestamp() then 'failed'
      when (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id)>=(select dispatch_budget from public.measurement_runs where id=v_task.run_id) then 'failed' else 'queued' end,
    available_at=clock_timestamp()+make_interval(secs=>v_delay),
    lease_token=case when v_cancelled is not null or v_permanent or attempts>=least(max_attempts,(select max_attempts from app_private.worker_limits where singleton))
      or deadline_at<=clock_timestamp() or (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id)>=(select dispatch_budget from public.measurement_runs where id=v_task.run_id) then lease_token else null end,
    lease_expires_at=null,last_error=p_error where id=p_task_id;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then return false; end if;
  if v_cancelled is not null and not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='leased') then
    update public.measurement_runs set status='cancelled' where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  elsif not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status in ('queued','leased')) then
    update public.measurement_runs set status=case when exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='completed') then 'partial' else 'failed' end
      where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  end if;
  return true;
end;
$$;

-- Returns true when this call settled the attempt or identically replays an earlier settlement by the same fence,
-- false for a stale/late first publication (nothing written), and raises on a contradictory replay.
create function app_private.settle_measurement_attempt(
  p_task_id uuid, p_lease_token uuid, p_attempt integer, p_outcome text, p_error_code text,
  p_retry_after_seconds integer, p_provenance jsonb, p_usage jsonb, p_observation jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_run_id uuid; v_prior public.measurement_task_attempts%rowtype; v_prior_observation jsonb;
begin
  if p_task_id is null or p_lease_token is null or p_attempt is null or p_attempt < 1
     or p_outcome is null or p_outcome not in ('completed','failed')
     or jsonb_typeof(p_provenance) is distinct from 'object' or jsonb_typeof(p_usage) is distinct from 'object'
     or (p_outcome='completed' and (jsonb_typeof(p_observation) is distinct from 'object' or p_error_code is not null))
     or (p_outcome='failed' and (p_observation is not null or p_error_code is null or btrim(p_error_code)='' or length(p_error_code)>120)) then
    raise exception 'Invalid measurement settlement' using errcode='22023';
  end if;

  -- Same lock domain and order as claim/finish/fail/cancel/reconcile: advisory lock, run row, task row.
  select run_id into v_run_id from public.measurement_tasks where id=p_task_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  perform 1 from public.measurement_runs where id=v_run_id for update;
  perform 1 from public.measurement_tasks where id=p_task_id for update;

  select a.* into v_prior from public.measurement_task_attempts a where a.task_id=p_task_id and a.attempt=p_attempt;
  if found then
    select o.observation into v_prior_observation from public.measurement_observations o where o.task_id=p_task_id and o.attempt=p_attempt;
    if v_prior.lease_token=p_lease_token and v_prior.outcome=p_outcome and v_prior.error_code is not distinct from p_error_code
       and v_prior.provenance=p_provenance and v_prior.usage=p_usage and v_prior_observation is not distinct from p_observation then
      return true;
    end if;
    raise exception 'Contradictory settlement replay for task % attempt %', p_task_id, p_attempt using errcode='23505';
  end if;

  if not exists(select 1 from public.measurement_tasks t where t.id=p_task_id and t.status='leased' and t.attempts=p_attempt
      and t.lease_token=p_lease_token and t.lease_expires_at>clock_timestamp()) then
    return false;
  end if;

  insert into public.measurement_task_attempts(task_id,attempt,lease_token,outcome,error_code,provenance,usage)
    values(p_task_id,p_attempt,p_lease_token,p_outcome,p_error_code,p_provenance,p_usage);
  if p_outcome='completed' then
    insert into public.measurement_observations(task_id,attempt,observation) values(p_task_id,p_attempt,p_observation);
    if not app_private.finish_measurement_task(p_task_id,p_lease_token,jsonb_build_object('selectedAttempt',p_attempt)) then
      raise exception 'Fenced completion was not applied' using errcode='40001';
    end if;
  elsif not app_private.fail_measurement_task(p_task_id,p_lease_token,p_error_code,p_retry_after_seconds) then
    raise exception 'Fenced failure was not applied' using errcode='40001';
  end if;
  return true;
end;
$$;
revoke all on function app_private.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function app_private.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb) to service_role;
create function public.settle_measurement_attempt(
  p_task_id uuid, p_lease_token uuid, p_attempt integer, p_outcome text, p_error_code text,
  p_retry_after_seconds integer, p_provenance jsonb, p_usage jsonb, p_observation jsonb
) returns boolean language sql security definer set search_path = '' as $$
  select app_private.settle_measurement_attempt(p_task_id,p_lease_token,p_attempt,p_outcome,p_error_code,p_retry_after_seconds,p_provenance,p_usage,p_observation)
$$;
revoke all on function public.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb) to service_role;

-- Workers settle only through the evidence-carrying command; bare completion/failure is no longer an API path.
revoke execute on function public.finish_measurement_task(uuid,uuid,jsonb), public.fail_measurement_task(uuid,uuid,text,integer),
  app_private.finish_measurement_task(uuid,uuid,jsonb), app_private.fail_measurement_task(uuid,uuid,text,integer) from service_role;
