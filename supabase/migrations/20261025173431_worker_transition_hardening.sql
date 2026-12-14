-- Keep the retry transition observable to schema lint and fail closed on an unexpected row count.
create or replace function app_private.fail_measurement_task(p_task_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_task public.measurement_tasks%rowtype; v_cancelled timestamptz; v_rows integer; v_delay integer;
begin
  if p_error is null or btrim(p_error)='' or length(p_error)>120 then raise exception 'Invalid task failure code' using errcode='22023'; end if;
  if p_retry_after_seconds is not null and p_retry_after_seconds not between 0 and 300 then raise exception 'Invalid retry delay' using errcode='22023'; end if;
  select t.* into v_task from public.measurement_tasks t where t.id=p_task_id and t.status='leased'
    and t.lease_token=p_lease_token and t.lease_expires_at > clock_timestamp() for update;
  if not found then return exists(select 1 from public.measurement_tasks where id=p_task_id and status in ('failed','cancelled') and lease_token=p_lease_token); end if;
  select cancel_requested_at into v_cancelled from public.measurement_runs where id=v_task.run_id for update;
  v_delay := coalesce(p_retry_after_seconds, least(300, (5 * power(2, greatest(v_task.attempts - 1,0)))::integer));
  update public.measurement_tasks set status=case
      when v_cancelled is not null then 'cancelled'
      when attempts >= least(max_attempts,(select max_attempts from app_private.worker_limits where singleton)) or deadline_at <= clock_timestamp() then 'failed'
      when (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id) >= (select dispatch_budget from public.measurement_runs where id=v_task.run_id) then 'failed'
      else 'queued' end,
    available_at=clock_timestamp()+make_interval(secs=>v_delay),
    lease_token=case when v_cancelled is not null
      or attempts >= least(max_attempts,(select max_attempts from app_private.worker_limits where singleton))
      or deadline_at <= clock_timestamp()
      or (select coalesce(sum(attempts),0) from public.measurement_tasks where run_id=v_task.run_id) >= (select dispatch_budget from public.measurement_runs where id=v_task.run_id)
      then lease_token else null end,
    lease_expires_at=null, last_error=p_error
  where id=p_task_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then return false; end if;
  if v_cancelled is not null and not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='leased') then
    update public.measurement_runs set status='cancelled' where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  elsif not exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status in ('queued','leased')) then
    update public.measurement_runs set status=case when exists(select 1 from public.measurement_tasks where run_id=v_task.run_id and status='failed') then 'partial' else 'failed' end
    where id=v_task.run_id and status not in ('completed','partial','failed','cancelled');
  end if;
  return true;
end;
$$;

create or replace function app_private.reconcile_measurement_work(p_limit integer default 100)
returns table(recovered_tasks integer, recovered_outbox integer, terminal_tasks integer, stalled_runs integer)
language plpgsql security definer set search_path = '' as $$
declare v_task integer; v_outbox integer; v_terminal integer; v_stalled integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 1000 then raise exception 'Invalid reconciliation limit' using errcode='22023'; end if;
  update public.measurement_tasks t set status='failed', last_error='deadline-exhausted'
  where t.id in (select candidate.id from public.measurement_tasks candidate where candidate.status='queued' and candidate.deadline_at<=clock_timestamp() order by candidate.deadline_at limit p_limit);
  update public.measurement_tasks t set status='failed', last_error='run-budget-exhausted'
  where t.id in (select candidate.id from public.measurement_tasks candidate join public.measurement_runs r on r.id=candidate.run_id
    where candidate.status='queued' and (select coalesce(sum(x.attempts),0) from public.measurement_tasks x where x.run_id=r.id)>=r.dispatch_budget
    order by candidate.created_at limit p_limit);
  with expired as (
    select t.id, t.run_id from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id
    where t.status='leased' and t.lease_expires_at<=clock_timestamp() order by t.lease_expires_at for update of t skip locked limit p_limit
  ) update public.measurement_tasks t set status=case
      when t.attempts>=least(t.max_attempts,(select max_attempts from app_private.worker_limits where singleton)) or t.deadline_at<=clock_timestamp() then 'failed'
      when r.cancel_requested_at is not null then 'cancelled' else 'queued' end,
    lease_token=null, lease_expires_at=null,
    available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(t.attempts-1,0)))::integer)),
    last_error=case when r.cancel_requested_at is not null then 'cancelled-in-flight-lease-expired' else 'worker-lease-expired' end
  from expired e join public.measurement_runs r on r.id=e.run_id where t.id=e.id;
  get diagnostics v_task=row_count;
  with expired as (
    select o.id from app_private.outbox_events o where o.status='leased' and o.lease_expires_at<=clock_timestamp()
    order by o.lease_expires_at for update skip locked limit p_limit
  ) update app_private.outbox_events o set status=case when o.attempts>=o.max_attempts then 'failed' else 'pending' end,
    lease_token=null, lease_expires_at=null, available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(o.attempts-1,0)))::integer))
  from expired e where o.id=e.id;
  get diagnostics v_outbox=row_count;
  update public.measurement_runs r set status='cancelled'
  where r.cancel_requested_at is not null and r.status not in ('completed','partial','failed','cancelled')
    and not exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='leased');
  update public.measurement_runs r set stalled_at=clock_timestamp(), stalled_reason='all task attempts exhausted or deadline elapsed',
    status=case when exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='completed') then 'partial' else 'failed' end
  where r.status in ('queued','discovering','running') and r.cancel_requested_at is null
    and exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status='failed')
    and not exists(select 1 from public.measurement_tasks t where t.run_id=r.id and t.status in ('queued','leased'));
  get diagnostics v_stalled=row_count;
  select count(*)::integer into v_terminal from public.measurement_tasks where last_error in ('deadline-exhausted','run-budget-exhausted');
  return query select v_task,v_outbox,v_terminal,v_stalled;
end;
$$;
