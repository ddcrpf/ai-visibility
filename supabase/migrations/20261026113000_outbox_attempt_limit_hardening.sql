-- Keep already-applied transition serialization migration immutable; honor the global outbox attempt ceiling in both failure paths.
create or replace function app_private.fail_measurement_outbox(p_event_id uuid,p_lease_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_run_id uuid; v_rows integer; v_attempts integer; v_max integer;
begin
  select run_id into v_run_id from app_private.outbox_events where id=p_event_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  select outbox_max_attempts into strict v_max from app_private.worker_limits where singleton;
  perform 1 from public.measurement_runs where id=v_run_id for update;
  update app_private.outbox_events o set status=case when o.attempts>=least(o.max_attempts,v_max) then 'failed' else 'pending' end,
    available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(o.attempts-1,0)))::integer)),
    lease_token=case when o.attempts>=least(o.max_attempts,v_max) then o.lease_token else null end,lease_expires_at=null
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
