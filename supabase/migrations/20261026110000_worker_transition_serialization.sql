-- Serialize state transitions through one lock domain and make run-level budgets atomic.
alter table public.measurement_runs alter column dispatch_budget set default 30;

create or replace function app_private.set_run_dispatch_budget()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.dispatch_budget := greatest(new.task_limit, 1) * 3;
  return new;
end;
$$;
create trigger measurement_run_dispatch_budget before insert on public.measurement_runs
for each row execute function app_private.set_run_dispatch_budget();
revoke all on function app_private.set_run_dispatch_budget() from public, anon, authenticated, service_role;

create or replace function app_private.claim_measurement_outbox(p_limit integer default 20)
returns table(event_id uuid, organization_id uuid, run_id uuid, event_type text, payload jsonb, lease_token uuid, attempts integer, lease_expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_limits app_private.worker_limits%rowtype;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'Invalid outbox claim limit' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(771902, 0);
  select * into strict v_limits from app_private.worker_limits where singleton;
  return query
  with candidates as (
    select o.id from app_private.outbox_events o
    join public.measurement_runs r on r.id = o.run_id and r.organization_id = o.organization_id
    where o.status = 'pending' and o.available_at <= clock_timestamp()
      and o.attempts < least(o.max_attempts, v_limits.outbox_max_attempts)
      and r.cancel_requested_at is null and r.status in ('queued','discovering','running')
    order by o.available_at, o.created_at for update of o skip locked
    limit least(p_limit, greatest(0, v_limits.global_concurrency - (select count(*) from app_private.outbox_events a where a.status='leased' and a.lease_expires_at > clock_timestamp())))
  ), claimed as (
    update app_private.outbox_events o set status='leased', attempts=o.attempts+1,
      lease_token=gen_random_uuid(), lease_expires_at=clock_timestamp()+make_interval(secs=>v_limits.lease_seconds)
    from candidates c where o.id=c.id
    returning o.id,o.organization_id,o.run_id,o.event_type,o.payload,o.lease_token,o.attempts,o.lease_expires_at
  ) select * from claimed;
end;
$$;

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
  ), candidates as (
    select e.id from eligible e,counts c
    where e.budget_rank<=e.remaining_budget
      and e.global_rank<=least(p_limit,v_limits.global_concurrency-c.active_global)
      and e.provider_active+e.provider_rank<=v_limits.provider_concurrency
      and e.tenant_active+e.tenant_rank<=v_limits.tenant_concurrency
      and e.run_active+e.run_rank<=v_limits.run_concurrency
    order by e.available_at,e.created_at
  ), claimed as (
    update public.measurement_tasks t set status='leased',attempts=t.attempts+1,lease_token=gen_random_uuid(),
      lease_expires_at=clock_timestamp()+make_interval(secs=>v_limits.lease_seconds)
    from candidates c where t.id=c.id
    returning t.id,t.organization_id,t.run_id,t.target_key,t.question_id,t.input,t.provider_key,t.lease_token,t.attempts,t.lease_expires_at,t.created_at
  ) select * from claimed;
end;
$$;

create or replace function app_private.finish_measurement_task(p_task_id uuid,p_lease_token uuid,p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_run_id uuid; v_cancelled timestamptz; v_rows integer;
begin
  select run_id into v_run_id from public.measurement_tasks where id=p_task_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  select cancel_requested_at into v_cancelled from public.measurement_runs where id=v_run_id for update;
  update public.measurement_tasks t set status='completed',input=t.input||jsonb_build_object('result',p_result),last_error=null
    where t.id=p_task_id and t.status='leased' and t.lease_token=p_lease_token and t.lease_expires_at>clock_timestamp();
  get diagnostics v_rows=row_count;
  if v_rows=0 then return exists(select 1 from public.measurement_tasks where id=p_task_id and status='completed' and lease_token=p_lease_token); end if;
  if v_cancelled is not null and not exists(select 1 from public.measurement_tasks where run_id=v_run_id and status='leased') then
    update public.measurement_runs set status='cancelled' where id=v_run_id and status not in ('completed','partial','failed','cancelled');
  elsif not exists(select 1 from public.measurement_tasks where run_id=v_run_id and status in ('queued','leased')) then
    update public.measurement_runs set status=case
      when exists(select 1 from public.measurement_tasks where run_id=v_run_id and status='completed')
        and exists(select 1 from public.measurement_tasks where run_id=v_run_id and status='failed') then 'partial'
      when exists(select 1 from public.measurement_tasks where run_id=v_run_id and status='completed') then 'completed'
      else 'failed' end
    where id=v_run_id and status not in ('completed','partial','failed','cancelled');
  end if;
  return true;
end;
$$;

create or replace function app_private.fail_measurement_task(p_task_id uuid,p_lease_token uuid,p_error text,p_retry_after_seconds integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_task public.measurement_tasks%rowtype; v_cancelled timestamptz; v_rows integer; v_delay integer;
begin
  if p_error is null or btrim(p_error)='' or length(p_error)>120 then raise exception 'Invalid task failure code' using errcode='22023'; end if;
  if p_retry_after_seconds is not null and p_retry_after_seconds not between 0 and 300 then raise exception 'Invalid retry delay' using errcode='22023'; end if;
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
      when attempts>=least(max_attempts,(select max_attempts from app_private.worker_limits where singleton)) or deadline_at<=clock_timestamp() then 'failed'
      when (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id)>=
        (select dispatch_budget from public.measurement_runs where id=v_task.run_id) then 'failed' else 'queued' end,
    available_at=clock_timestamp()+make_interval(secs=>v_delay),
    lease_token=case when v_cancelled is not null or attempts>=least(max_attempts,(select max_attempts from app_private.worker_limits where singleton))
      or deadline_at<=clock_timestamp() or (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id)>=
        (select dispatch_budget from public.measurement_runs where id=v_task.run_id) then lease_token else null end,
    lease_expires_at=null,last_error=p_error where id=p_task_id;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then return false; end if;
  if v_cancelled is not null and not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='leased') then
    update public.measurement_runs set status='cancelled' where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  elsif not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status in ('queued','leased')) then
    update public.measurement_runs set status=case
      when exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='completed') then 'partial' else 'failed' end
    where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  end if;
  return true;
end;
$$;

create or replace function app_private.cancel_measurement_run(p_run_id uuid,p_organization_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  perform pg_advisory_xact_lock(771902,0);
  perform 1 from public.measurement_runs where id=p_run_id and organization_id=p_organization_id for update;
  if not found then return false; end if;
  update public.measurement_runs set cancel_requested_at=coalesce(cancel_requested_at,clock_timestamp())
    where id=p_run_id and organization_id=p_organization_id and status not in ('completed','partial','failed','cancelled');
  get diagnostics v_rows=row_count;
  if v_rows=0 then return exists(select 1 from public.measurement_runs where id=p_run_id and organization_id=p_organization_id and status='cancelled' and cancel_requested_at is not null); end if;
  update public.measurement_tasks set status='cancelled',lease_token=null,lease_expires_at=null
    where run_id=p_run_id and organization_id=p_organization_id and status='queued';
  update app_private.outbox_events set status='cancelled',lease_token=null,lease_expires_at=null
    where run_id=p_run_id and organization_id=p_organization_id and status in ('pending','leased');
  if not exists(select 1 from public.measurement_tasks where run_id=p_run_id and status='leased') then
    update public.measurement_runs set status='cancelled' where id=p_run_id;
  end if;
  return true;
end;
$$;

create or replace function app_private.fail_measurement_outbox(p_event_id uuid,p_lease_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_run_id uuid; v_rows integer; v_attempts integer; v_max integer;
begin
  select run_id into v_run_id from app_private.outbox_events where id=p_event_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  perform 1 from public.measurement_runs where id=v_run_id for update;
  update app_private.outbox_events o set status=case when o.attempts>=o.max_attempts then 'failed' else 'pending' end,
    available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(o.attempts-1,0)))::integer)),
    lease_token=case when o.attempts>=o.max_attempts then o.lease_token else null end,lease_expires_at=null
  where o.id=p_event_id and o.status='leased' and o.lease_token=p_lease_token and o.lease_expires_at>clock_timestamp()
  returning o.attempts,o.max_attempts into v_attempts,v_max;
  get diagnostics v_rows=row_count;
  if v_rows=1 then return true; end if;
  return exists(select 1 from app_private.outbox_events where id=p_event_id and status='failed' and lease_token=p_lease_token);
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
  update app_private.outbox_events o set status=case when o.attempts>=o.max_attempts then 'failed' else 'pending' end,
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
  select count(*)::integer into v_terminal from public.measurement_tasks where status='failed' and last_error in ('deadline-exhausted','run-budget-exhausted','outbox-delivery-exhausted');
  return query select v_task,v_outbox,v_terminal,v_stalled;
end;
$$;

grant execute on function app_private.claim_measurement_outbox(integer),app_private.claim_measurement_tasks(integer),
  app_private.finish_measurement_task(uuid,uuid,jsonb),app_private.fail_measurement_task(uuid,uuid,text,integer),
  app_private.cancel_measurement_run(uuid,uuid),app_private.fail_measurement_outbox(uuid,uuid),app_private.reconcile_measurement_work(integer) to service_role;
