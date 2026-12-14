-- Keep the accepted outbox retry behavior; remove an unused RETURNING target flagged by schema lint.
create or replace function app_private.fail_measurement_outbox(p_event_id uuid,p_lease_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_run_id uuid; v_rows integer; v_max integer;
begin
  select run_id into v_run_id from app_private.outbox_events where id=p_event_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(771902,0);
  select outbox_max_attempts into strict v_max from app_private.worker_limits where singleton;
  perform 1 from public.measurement_runs where id=v_run_id for update;
  update app_private.outbox_events o set status=case when o.attempts>=least(o.max_attempts,v_max) then 'failed' else 'pending' end,
    available_at=clock_timestamp()+make_interval(secs=>least(300,(5*power(2,greatest(o.attempts-1,0)))::integer)),
    lease_token=case when o.attempts>=least(o.max_attempts,v_max) then o.lease_token else null end,lease_expires_at=null
  where o.id=p_event_id and o.status='leased' and o.lease_token=p_lease_token and o.lease_expires_at>clock_timestamp();
  get diagnostics v_rows=row_count;
  if v_rows=1 then return true; end if;
  return exists(select 1 from app_private.outbox_events where id=p_event_id and status='failed' and lease_token=p_lease_token);
end;
$$;
