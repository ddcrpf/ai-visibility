-- Local quickstart store. Not the application schema in supabase/migrations.
create table if not exists quickstart_runs (
  id text primary key,
  name text not null,
  status text not null,
  dry_run boolean not null,
  estimate_usd numeric not null,
  spent_usd numeric not null,
  spend_cap_usd numeric,
  created_at timestamptz not null default now()
);

alter table quickstart_runs add column if not exists brand_id text;
alter table quickstart_runs add column if not exists brand_name text;
alter table quickstart_runs add column if not exists updated_at timestamptz;
update quickstart_runs set updated_at = created_at where updated_at is null;
alter table quickstart_runs alter column updated_at set default now();
alter table quickstart_runs alter column updated_at set not null;

create table if not exists quickstart_results (
  id bigserial primary key,
  run_id text not null references quickstart_runs (id),
  collector_id text not null,
  location_support text not null,
  city text,
  task_key text,
  repetition integer,
  question text not null,
  answer_text text,
  cost_usd numeric,
  labels jsonb,
  error text
);

alter table quickstart_results add column if not exists task_key text;
alter table quickstart_results add column if not exists repetition integer;
