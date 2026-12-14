-- Immutable, versioned report snapshots of finished runs and each study's latest-report pointer.
-- Both are written only by publish_report_snapshot, under the M2 lock order, in one transaction.
create table public.report_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  study_id uuid not null,
  study_version_id uuid not null,
  run_id uuid not null unique,
  scoring_version text not null check (length(btrim(scoring_version)) between 1 and 60),
  comparability_key text not null check (comparability_key ~ '^[a-f0-9]{64}$'),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (study_id, organization_id) references public.studies(id, organization_id),
  foreign key (study_version_id, organization_id) references public.study_versions(id, organization_id),
  foreign key (run_id, organization_id) references public.measurement_runs(id, organization_id)
);

create table public.study_report_pointers (
  study_id uuid primary key,
  organization_id uuid not null references public.organizations(id),
  latest_snapshot_id uuid not null,
  updated_at timestamptz not null default now(),
  foreign key (study_id, organization_id) references public.studies(id, organization_id),
  foreign key (latest_snapshot_id, organization_id) references public.report_snapshots(id, organization_id)
);

create index report_snapshots_study_idx on public.report_snapshots(organization_id, study_id, created_at desc);
create index report_snapshots_version_idx on public.report_snapshots(study_version_id, organization_id);
create index study_report_pointers_organization_idx on public.study_report_pointers(organization_id);
create index study_report_pointers_snapshot_idx on public.study_report_pointers(latest_snapshot_id, organization_id);

create function app_private.reject_snapshot_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Report snapshots are immutable' using errcode = '55000';
end;
$$;
revoke all on function app_private.reject_snapshot_change() from public, anon, authenticated, service_role;
create trigger report_snapshots_immutable
before update or delete on public.report_snapshots
for each row execute function app_private.reject_snapshot_change();

alter table public.report_snapshots enable row level security;
alter table public.study_report_pointers enable row level security;
create policy snapshot_read on public.report_snapshots for select to authenticated
  using (app_private.is_active_member(organization_id));
create policy pointer_read on public.study_report_pointers for select to authenticated
  using (app_private.is_active_member(organization_id));
revoke all on public.report_snapshots, public.study_report_pointers from public, anon, authenticated, service_role;
grant select on public.report_snapshots, public.study_report_pointers to authenticated, service_role;

-- Returns the snapshot id. An identical replay returns the existing id; any other payload for the same run
-- raises 23505. The pointer only moves to a snapshot of a run at least as new as the one it points to.
create function app_private.publish_report_snapshot(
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
  return v_id;
end;
$$;
revoke all on function app_private.publish_report_snapshot(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function app_private.publish_report_snapshot(uuid,text,text,jsonb) to service_role;

create function public.publish_report_snapshot(
  p_run_id uuid, p_scoring_version text, p_comparability_key text, p_payload jsonb
) returns uuid language sql security definer set search_path = '' as $$
  select app_private.publish_report_snapshot(p_run_id, p_scoring_version, p_comparability_key, p_payload)
$$;
revoke all on function public.publish_report_snapshot(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.publish_report_snapshot(uuid,text,text,jsonb) to service_role;
