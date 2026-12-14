-- Recurring tracking: one schedule per organization that re-runs its latest report each UTC day or ISO week.
-- Runs are created through create_measurement_run with idempotency key tracking:<cadence>:<period>, so a period
-- gets at most one run however many workers tick. See docs/architecture/recurring-tracking.md.
create table public.tracking_schedules (
  organization_id uuid primary key references public.organizations(id),
  study_id uuid not null,
  cadence text not null check (cadence in ('weekly', 'daily')),
  paused boolean not null default false,
  actor_id text not null check (length(btrim(actor_id)) between 1 and 200),
  last_period text check (last_period ~ '^[0-9]{4}-(W[0-9]{2}|[0-9]{2}-[0-9]{2})$'),
  last_run_id uuid,
  last_error text check (last_error ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  last_attempted_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (study_id, organization_id) references public.studies(id, organization_id),
  foreign key (last_run_id, organization_id) references public.measurement_runs(id, organization_id)
);
create index tracking_schedules_study_idx on public.tracking_schedules(study_id, organization_id);
create index tracking_schedules_run_idx on public.tracking_schedules(last_run_id, organization_id);

alter table public.tracking_schedules enable row level security;
create policy tracking_schedule_read on public.tracking_schedules for select to authenticated
  using (app_private.is_active_member(organization_id));
revoke all on public.tracking_schedules from public, anon, authenticated, service_role;
grant select on public.tracking_schedules to authenticated, service_role;

-- The UTC day (YYYY-MM-DD) or ISO week (IYYY-Www) containing p_at.
create function app_private.tracking_period(p_cadence text, p_at timestamptz)
returns text language sql stable set search_path = '' as $$
  select case p_cadence
    when 'daily' then to_char(p_at at time zone 'UTC', 'YYYY-MM-DD')
    when 'weekly' then to_char(p_at at time zone 'UTC', 'IYYY-"W"IW')
  end
$$;
revoke all on function app_private.tracking_period(text, timestamptz) from public, anon, authenticated, service_role;

-- Owners and admins only. Tracks the organization's latest reported study. A new schedule or a changed cadence
-- starts at the current period, so the report just run counts for it and the first scheduled run is next period.
create function public.set_tracking_schedule(p_organization_id uuid, p_actor_id text, p_cadence text, p_paused boolean)
returns table(cadence text, paused boolean, last_period text)
language plpgsql security definer set search_path = '' as $$
declare v_study uuid; v_period text;
begin
  if p_cadence is null or p_cadence not in ('weekly', 'daily') or p_paused is null then
    raise exception 'Invalid tracking schedule' using errcode = '22023';
  end if;
  if not exists (
    select 1 from app_private.memberships m
    where m.organization_id = p_organization_id and m.clerk_user_id = p_actor_id and m.active and m.role in ('owner', 'admin')
  ) then
    raise exception 'Only an owner or admin can change tracking' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('tracking:' || p_organization_id::text));
  select p.study_id into v_study from public.study_report_pointers p
    where p.organization_id = p_organization_id order by p.updated_at desc limit 1;
  if v_study is null then raise exception 'No report to track' using errcode = 'P0002'; end if;
  v_period := app_private.tracking_period(p_cadence, clock_timestamp());
  insert into public.tracking_schedules as s(organization_id, study_id, cadence, paused, actor_id, last_period, updated_at)
    values (p_organization_id, v_study, p_cadence, p_paused, p_actor_id, v_period, clock_timestamp())
  on conflict (organization_id) do update set
    study_id = excluded.study_id, paused = excluded.paused, actor_id = excluded.actor_id,
    last_period = case when s.cadence = excluded.cadence then s.last_period else excluded.last_period end,
    cadence = excluded.cadence, last_error = null, last_attempted_at = null, updated_at = excluded.updated_at;
  return query select s.cadence, s.paused, s.last_period from public.tracking_schedules s where s.organization_id = p_organization_id;
end;
$$;
revoke all on function public.set_tracking_schedule(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.set_tracking_schedule(uuid, text, text, boolean) to service_role;

-- Active schedules without a run for the current period, whose organization has quota left and that have not
-- failed in the last 15 minutes, with the latest version of the tracked study.
create function public.due_tracking_runs(p_limit integer default 50)
returns table(organization_id uuid, study_id uuid, study_version_id uuid, brand_id uuid, actor_id text, cadence text, period text, definition jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'Invalid tracking limit' using errcode = '22023'; end if;
  return query
  select s.organization_id, s.study_id, v.id, st.brand_id, s.actor_id, s.cadence,
    app_private.tracking_period(s.cadence, clock_timestamp()), v.definition
  from public.tracking_schedules s
  join public.studies st on st.id = s.study_id and st.organization_id = s.organization_id
  cross join lateral (
    select x.id, x.definition from public.study_versions x
    where x.study_id = s.study_id and x.organization_id = s.organization_id
    order by x.created_at desc, x.id limit 1
  ) v
  cross join lateral app_private.organization_quota_state(s.organization_id) q
  where not s.paused
    and s.last_period is distinct from app_private.tracking_period(s.cadence, clock_timestamp())
    and (s.last_error is null or s.last_attempted_at < clock_timestamp() - interval '15 minutes')
    and q.daily_used < q.daily_limit and q.monthly_used < q.monthly_limit
  order by s.updated_at, s.organization_id
  limit p_limit;
end;
$$;
revoke all on function public.due_tracking_runs(integer) from public, anon, authenticated;
grant execute on function public.due_tracking_runs(integer) to service_role;

-- Success (a run id) records the period; failure (an opaque code) keeps the period so it is retried after back-off.
create function public.record_tracking_run(p_organization_id uuid, p_period text, p_run_id uuid, p_error text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  if (p_run_id is null) = (p_error is null) or p_period is null then
    raise exception 'Exactly one of run id or error is required' using errcode = '22023';
  end if;
  if p_run_id is not null and not exists (
    select 1 from public.measurement_runs r where r.id = p_run_id and r.organization_id = p_organization_id
  ) then
    raise exception 'Unknown measurement run' using errcode = 'P0002';
  end if;
  update public.tracking_schedules s set
    last_period = case when p_run_id is null then s.last_period else p_period end,
    last_run_id = coalesce(p_run_id, s.last_run_id),
    last_error = p_error,
    last_attempted_at = clock_timestamp()
  where s.organization_id = p_organization_id;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;
revoke all on function public.record_tracking_run(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.record_tracking_run(uuid, text, uuid, text) to service_role;
