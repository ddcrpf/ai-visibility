-- Database hygiene from the Supabase performance advisor (all INFO level).
-- 1. Covering indexes for the 12 foreign keys that had none, with the foreign key's columns leading in its order.
--    Several tables already have an index that starts with organization_id, which does not cover a key that starts
--    with the child id, so those are added here too.
create index if not exists operational_alerts_organization_id_idx on app_private.operational_alerts (organization_id);
create index if not exists outbox_events_run_org_fk_idx on app_private.outbox_events (run_id, organization_id);
create index if not exists processed_billing_events_subscription_id_idx on app_private.processed_billing_events (subscription_id);
create index if not exists measurement_observations_task_attempt_idx on public.measurement_observations (task_id, attempt);
create index if not exists measurement_runs_study_version_org_fk_idx on public.measurement_runs (study_version_id, organization_id);
create index if not exists measurement_tasks_run_org_fk_idx on public.measurement_tasks (run_id, organization_id);
create index if not exists report_snapshots_run_org_fk_idx on public.report_snapshots (run_id, organization_id);
create index if not exists report_snapshots_study_org_fk_idx on public.report_snapshots (study_id, organization_id);
create index if not exists studies_brand_org_fk_idx on public.studies (brand_id, organization_id);
create index if not exists study_report_baselines_study_org_fk_idx on public.study_report_baselines (study_id, organization_id);
create index if not exists study_report_pointers_study_org_fk_idx on public.study_report_pointers (study_id, organization_id);
create index if not exists study_versions_study_org_fk_idx on public.study_versions (study_id, organization_id);

-- 2. app_private.provider_prices had no primary key. Its natural key includes an expression
--    (coalesce(prompt_tokens_up_to, 2147483647)), which a primary key cannot use, so the unique index is kept and a
--    surrogate id becomes the primary key. Nothing references this table.
alter table app_private.provider_prices add column if not exists id uuid not null default gen_random_uuid();
alter table app_private.provider_prices add constraint provider_prices_pkey primary key (id);
