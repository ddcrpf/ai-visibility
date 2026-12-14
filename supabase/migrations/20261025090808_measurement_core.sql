-- Application state only. JWT signature/issuer validation belongs to the trusted gateway.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated, service_role;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  clerk_organization_id text not null unique check (btrim(clerk_organization_id) <> ''),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

create table app_private.memberships (
  organization_id uuid not null references public.organizations(id),
  clerk_user_id text not null check (btrim(clerk_user_id) <> ''),
  role text not null check (role in ('owner', 'admin', 'member')),
  active boolean not null default true,
  primary key (organization_id, clerk_user_id)
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

create table public.studies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  brand_id uuid not null,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (brand_id, organization_id) references public.brands(id, organization_id)
);

create table public.study_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  study_id uuid not null,
  panel_version text not null check (btrim(panel_version) <> ''),
  method_version text not null check (btrim(method_version) <> ''),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (study_id, organization_id) references public.studies(id, organization_id)
);

create table public.measurement_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  study_version_id uuid not null,
  requested_by text not null check (btrim(requested_by) <> ''),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 1 and 200),
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'queued' check (status in (
    'queued', 'discovering', 'running', 'classifying', 'aggregating',
    'completed', 'partial', 'failed', 'cancelled'
  )),
  task_limit integer not null check (task_limit > 0),
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, idempotency_key),
  foreign key (study_version_id, organization_id) references public.study_versions(id, organization_id)
);

create table public.measurement_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  run_id uuid not null,
  task_key text not null check (btrim(task_key) <> ''),
  target_key text not null check (btrim(target_key) <> ''),
  question_id text not null check (btrim(question_id) <> ''),
  repetition integer not null check (repetition > 0),
  input jsonb not null check (jsonb_typeof(input) = 'object'),
  status text not null default 'queued' check (status in ('queued', 'leased', 'completed', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (run_id, task_key),
  foreign key (run_id, organization_id) references public.measurement_runs(id, organization_id)
);

create table app_private.outbox_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  run_id uuid not null,
  event_type text not null check (btrim(event_type) <> ''),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'leased', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (run_id, event_type),
  foreign key (run_id, organization_id) references public.measurement_runs(id, organization_id)
);

create index brands_organization_idx on public.brands(organization_id);
create index studies_brand_idx on public.studies(organization_id, brand_id);
create index study_versions_study_idx on public.study_versions(organization_id, study_id);
create index measurement_runs_version_idx on public.measurement_runs(organization_id, study_version_id);
create index measurement_tasks_run_idx on public.measurement_tasks(organization_id, run_id);
create index measurement_tasks_dispatch_idx on public.measurement_tasks(status, available_at);
create index outbox_events_run_idx on app_private.outbox_events(organization_id, run_id);
create index outbox_events_dispatch_idx on app_private.outbox_events(status, available_at);

-- Clerk v1 org_id and v2 o.id are supported; inconsistent claims fail closed.
-- Never use user_metadata or a client-provided organization argument as membership.
create function app_private.is_active_member(p_organization_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  with claims as (
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb as jwt
  )
  select exists (
    select 1
    from app_private.memberships m
    join public.organizations o on o.id = m.organization_id
    cross join claims c
    where m.organization_id = p_organization_id
      and m.active
      and m.clerk_user_id = c.jwt ->> 'sub'
      and o.clerk_organization_id = coalesce(c.jwt ->> 'org_id', c.jwt #>> '{o,id}')
      and (
        c.jwt ->> 'org_id' is null or c.jwt #>> '{o,id}' is null
        or c.jwt ->> 'org_id' = c.jwt #>> '{o,id}'
      )
  );
$$;
revoke all on function app_private.is_active_member(uuid) from public, anon;
grant execute on function app_private.is_active_member(uuid) to authenticated, service_role;

create function app_private.reject_study_version_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Study versions are immutable' using errcode = '55000';
end;
$$;
revoke all on function app_private.reject_study_version_change() from public, anon, authenticated;
create trigger study_versions_immutable
before update or delete on public.study_versions
for each row execute function app_private.reject_study_version_change();

alter table public.organizations enable row level security;
alter table public.brands enable row level security;
alter table public.studies enable row level security;
alter table public.study_versions enable row level security;
alter table public.measurement_runs enable row level security;
alter table public.measurement_tasks enable row level security;

create policy organization_read on public.organizations for select to authenticated
  using (app_private.is_active_member(id));
create policy brand_read on public.brands for select to authenticated
  using (app_private.is_active_member(organization_id));
create policy study_read on public.studies for select to authenticated
  using (app_private.is_active_member(organization_id));
create policy version_read on public.study_versions for select to authenticated
  using (app_private.is_active_member(organization_id));
create policy run_read on public.measurement_runs for select to authenticated
  using (app_private.is_active_member(organization_id));
create policy task_read on public.measurement_tasks for select to authenticated
  using (app_private.is_active_member(organization_id));

revoke all on table public.organizations, public.brands, public.studies,
  public.study_versions, public.measurement_runs, public.measurement_tasks
  from public, anon, authenticated;
grant select on table public.organizations, public.brands, public.studies,
  public.study_versions, public.measurement_runs, public.measurement_tasks to authenticated;
grant select, insert, update, delete on table public.organizations, public.brands, public.studies,
  public.study_versions, public.measurement_runs, public.measurement_tasks to service_role;
revoke all on table app_private.memberships, app_private.outbox_events from public, anon, authenticated;
grant select, insert, update, delete on table app_private.memberships, app_private.outbox_events to service_role;
