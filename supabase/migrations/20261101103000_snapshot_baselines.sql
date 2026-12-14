-- Comparable baselines per (study, comparability key), written only for completed runs whose every planned
-- target published; durable snapshot-build failures so the worker sweep never retries unscorable runs.
create table public.study_report_baselines (
  study_id uuid not null,
  organization_id uuid not null references public.organizations(id),
  comparability_key text not null check (comparability_key ~ '^[a-f0-9]{64}$'),
  snapshot_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (study_id, comparability_key),
  foreign key (study_id, organization_id) references public.studies(id, organization_id),
  foreign key (snapshot_id, organization_id) references public.report_snapshots(id, organization_id)
);
create index study_report_baselines_organization_idx on public.study_report_baselines(organization_id);
create index study_report_baselines_snapshot_idx on public.study_report_baselines(snapshot_id, organization_id);

alter table public.study_report_baselines enable row level security;
create policy baseline_read on public.study_report_baselines for select to authenticated
  using (app_private.is_active_member(organization_id));
revoke all on public.study_report_baselines from public, anon, authenticated, service_role;
grant select on public.study_report_baselines to authenticated, service_role;

create table app_private.report_snapshot_failures (
  run_id uuid primary key references public.measurement_runs(id),
  reason text not null check (length(reason) between 1 and 80),
  recorded_at timestamptz not null default now()
);
revoke all on app_private.report_snapshot_failures from public, anon, authenticated, service_role;

-- Idempotent: the first recorded reason is kept. Reasons are opaque codes, never message text.
create function app_private.record_snapshot_failure(p_run_id uuid, p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_run_id is null or p_reason is null or p_reason !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$' then
    raise exception 'Invalid snapshot failure' using errcode='22023';
  end if;
  if not exists(select 1 from public.measurement_runs where id=p_run_id) then
    raise exception 'Unknown measurement run' using errcode='P0002';
  end if;
  insert into app_private.report_snapshot_failures(run_id, reason) values (p_run_id, p_reason)
    on conflict (run_id) do nothing;
  return true;
end;
$$;
revoke all on function app_private.record_snapshot_failure(uuid,text) from public, anon, authenticated;
grant execute on function app_private.record_snapshot_failure(uuid,text) to service_role;

create function public.record_snapshot_failure(p_run_id uuid, p_reason text)
returns boolean language sql security definer set search_path = '' as $$
  select app_private.record_snapshot_failure(p_run_id, p_reason)
$$;
revoke all on function public.record_snapshot_failure(uuid,text) from public, anon, authenticated;
grant execute on function public.record_snapshot_failure(uuid,text) to service_role;

-- True when the payload lists its targets and every target with planned work published. A target whose
-- planned count is not an explicit zero counts as planned, so malformed payloads never become baselines.
create function app_private.snapshot_is_baseline_eligible(p_payload jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_payload->'targets')='array' then not exists(
      select 1 from jsonb_array_elements(p_payload->'targets') t
      where case when jsonb_typeof(t)<>'object' then true
                 when t->>'status' is not distinct from 'published' then false
                 when jsonb_typeof(t->'planned')='number' then (t->>'planned')::numeric<>0
                 else true end)
    else false end
$$;
revoke all on function app_private.snapshot_is_baseline_eligible(jsonb) from public, anon, authenticated, service_role;

-- Same contract as 20261101100000 plus the baseline upsert. Neither the latest pointer nor a baseline moves
-- to a snapshot of a run older than the one it already points to.
create or replace function app_private.publish_report_snapshot(
  p_run_id uuid, p_scoring_version text, p_comparability_key text, p_payload jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_run public.measurement_runs%rowtype; v_study_id uuid; v_prior public.report_snapshots%rowtype; v_id uuid;
begin
  if p_run_id is null or p_scoring_version is null or length(btrim(p_scoring_version)) not between 1 and 60
     or p_comparability_key is null or p_comparability_key !~ '^[a-f0-9]{64}$'
     or jsonb_typeof(p_payload) is distinct from 'object'
     or p_payload->>'runId' is distinct from p_run_id::text
     or p_payload->>'scoringVersion' is distinct from p_scoring_version then
    raise exception 'Invalid report snapshot' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(771902,0);
  select r.* into v_run from public.measurement_runs r where r.id=p_run_id for update;
  if not found then raise exception 'Unknown measurement run' using errcode='P0002'; end if;
  if v_run.status not in ('completed','partial') then
    raise exception 'Run % is % and cannot be published', p_run_id, v_run.status using errcode='55000';
  end if;

  select s.* into v_prior from public.report_snapshots s where s.run_id=p_run_id;
  if found then
    if v_prior.scoring_version=p_scoring_version and v_prior.comparability_key=p_comparability_key and v_prior.payload=p_payload then
      return v_prior.id;
    end if;
    raise exception 'Contradictory snapshot replay for run %', p_run_id using errcode='23505';
  end if;

  select v.study_id into strict v_study_id from public.study_versions v
    where v.id=v_run.study_version_id and v.organization_id=v_run.organization_id;
  insert into public.report_snapshots(organization_id,study_id,study_version_id,run_id,scoring_version,comparability_key,payload)
    values (v_run.organization_id,v_study_id,v_run.study_version_id,p_run_id,p_scoring_version,p_comparability_key,p_payload)
    returning id into v_id;
  insert into public.study_report_pointers as p(study_id,organization_id,latest_snapshot_id,updated_at)
    values (v_study_id,v_run.organization_id,v_id,clock_timestamp())
  on conflict (study_id) do update set latest_snapshot_id=excluded.latest_snapshot_id, updated_at=excluded.updated_at
    where (select r.created_at from public.report_snapshots s join public.measurement_runs r on r.id=s.run_id
           where s.id=p.latest_snapshot_id) <= v_run.created_at;
  if v_run.status='completed' and app_private.snapshot_is_baseline_eligible(p_payload) then
    insert into public.study_report_baselines as b(study_id,organization_id,comparability_key,snapshot_id,updated_at)
      values (v_study_id,v_run.organization_id,p_comparability_key,v_id,clock_timestamp())
    on conflict (study_id,comparability_key) do update set snapshot_id=excluded.snapshot_id, updated_at=excluded.updated_at
      where (select r.created_at from public.report_snapshots s join public.measurement_runs r on r.id=s.run_id
             where s.id=b.snapshot_id) <= v_run.created_at;
  end if;
  return v_id;
end;
$$;
