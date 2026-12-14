begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();

-- Shape and privileges.
select has_table('public', 'tracking_schedules', 'each organization has at most one tracking schedule');
select ok((select relrowsecurity from pg_class where oid = 'public.tracking_schedules'::regclass), 'tracking schedules are protected by RLS');
select ok(has_table_privilege('authenticated', 'public.tracking_schedules', 'SELECT'), 'members read their schedule through RLS');
select ok(not has_table_privilege('authenticated', 'public.tracking_schedules', 'INSERT'), 'browser role cannot write schedules');
select ok(not has_table_privilege('service_role', 'public.tracking_schedules', 'UPDATE'), 'server role writes only through commands');
select ok(has_function_privilege('service_role', 'public.set_tracking_schedule(uuid,text,text,boolean)', 'EXECUTE'), 'server role saves schedules');
select ok(not has_function_privilege('authenticated', 'public.set_tracking_schedule(uuid,text,text,boolean)', 'EXECUTE'), 'browser role cannot save schedules');
select ok(not has_function_privilege('authenticated', 'public.due_tracking_runs(integer)', 'EXECUTE'), 'browser role cannot list due schedules');
select ok(not has_function_privilege('anon', 'public.record_tracking_run(uuid,text,uuid,text)', 'EXECUTE'), 'anonymous role cannot record runs');
select is(app_private.tracking_period('daily', '2026-11-01 23:30:00+00'), '2026-11-01', 'daily periods are UTC days');
select is(app_private.tracking_period('weekly', '2026-11-02 00:30:00+01'), '2026-W44', 'weekly periods are ISO weeks in UTC');
select is(app_private.tracking_period('weekly', '2026-11-02 00:30:00+00'), '2026-W45', 'a new ISO week starts Monday 00:00 UTC');

insert into public.organizations(id, clerk_organization_id, name) values
 ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A'),('22222222-2222-4222-8222-222222222222','clerk-b','Tenant B');
insert into app_private.memberships(organization_id, clerk_user_id, role) values
 ('11111111-1111-4111-8111-111111111111','user-a','owner'),('11111111-1111-4111-8111-111111111111','user-m','member'),
 ('22222222-2222-4222-8222-222222222222','user-b','owner');
insert into public.brands(id, organization_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A');
insert into public.studies(id, organization_id, brand_id, name) values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{"brand":{"id":"b"}}');

create function pg_temp.new_run(p_key text) returns uuid language sql as $$
  select run_id from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555',p_key,
    '{"runId":"r","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"t","connectorId":"fake","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"t","questionId":"q1","questionText":"Q1","repetition":1}]}'::jsonb,
    '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":1}'::jsonb)
$$;
create function pg_temp.week() returns text language sql as $$ select app_private.tracking_period('weekly', clock_timestamp()) $$;
create function pg_temp.schedule() returns public.tracking_schedules language sql as $$
  select * from public.tracking_schedules where organization_id='11111111-1111-4111-8111-111111111111'
$$;

select throws_ok($$select * from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','weekly',false)$$,
  'P0002', 'No report to track', 'tracking needs an existing report');

-- A published report: run, snapshot and latest pointer (fixtures written directly as postgres).
select pg_temp.new_run('report-1');
insert into public.report_snapshots(id, organization_id, study_id, study_version_id, run_id, scoring_version, comparability_key, payload)
  values ('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333',
    '55555555-5555-4555-8555-555555555555',(select id from public.measurement_runs where idempotency_key='report-1'),'scoring-v1',repeat('a',64),'{}');
insert into public.study_report_pointers(study_id, organization_id, latest_snapshot_id)
  values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','99999999-9999-4999-8999-999999999999');

select throws_ok($$select * from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-m','weekly',false)$$,
  '42501', 'Only an owner or admin can change tracking', 'members cannot change tracking');
select throws_ok($$select * from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-b','weekly',false)$$,
  '42501', 'Only an owner or admin can change tracking', 'another organization''s owner cannot change tracking');
select throws_ok($$select * from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','hourly',false)$$,
  '22023', 'Invalid tracking schedule', 'only weekly and daily cadences exist');

select results_eq($$select cadence, paused, last_period from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','weekly',false)$$,
  $$select 'weekly'::text, false, pg_temp.week()$$, 'a new schedule counts the current report for this week');
select is((pg_temp.schedule()).study_id, '33333333-3333-4333-8333-333333333333'::uuid, 'the schedule tracks the latest reported study');
select is((select count(*)::integer from public.due_tracking_runs(10)), 0, 'nothing is due in the period the report already covers');

update public.tracking_schedules set last_period='2000-W01';
select results_eq($$select organization_id, study_version_id, brand_id, actor_id, cadence, period, definition from public.due_tracking_runs(10)$$,
  $$select '11111111-1111-4111-8111-111111111111'::uuid, '55555555-5555-4555-8555-555555555555'::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
    'user-a'::text, 'weekly'::text, pg_temp.week(), '{"brand":{"id":"b"}}'::jsonb$$,
  'a new period makes the schedule due with the latest study version');

select is(public.record_tracking_run('11111111-1111-4111-8111-111111111111', pg_temp.week(), null, 'no-eligible-target'), true, 'a failed enqueue is recorded');
select is((pg_temp.schedule()).last_period, '2000-W01', 'a failure keeps the period open');
select is((select count(*)::integer from public.due_tracking_runs(10)), 0, 'a failed schedule backs off');
update public.tracking_schedules set last_attempted_at = clock_timestamp() - interval '16 minutes';
select is((select count(*)::integer from public.due_tracking_runs(10)), 1, 'it is retried after 15 minutes');

-- At most one run per period: the period key makes run creation idempotent.
select is(pg_temp.new_run('tracking:weekly:' || pg_temp.week()), pg_temp.new_run('tracking:weekly:' || pg_temp.week()), 'a repeated period key returns the same run');
select is(public.record_tracking_run('11111111-1111-4111-8111-111111111111', pg_temp.week(), pg_temp.new_run('tracking:weekly:' || pg_temp.week()), null), true, 'a created run is recorded');
select results_eq($$select last_period, last_error from public.tracking_schedules$$, $$select pg_temp.week(), null::text$$, 'success closes the period and clears the error');
select is((select count(*)::integer from public.due_tracking_runs(10)), 0, 'a recorded period is not due again');
select throws_ok($$select public.record_tracking_run('11111111-1111-4111-8111-111111111111', 'x', null, null)$$, '22023', null, 'a record needs a run or an error');
select throws_ok($$select public.record_tracking_run('11111111-1111-4111-8111-111111111111', '2026-W45', gen_random_uuid(), null)$$, 'P0002', null, 'a record cannot point at an unknown run');

update public.tracking_schedules set last_period='2000-W01';
select results_eq($$select paused from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','weekly',true)$$, $$values (true)$$, 'an owner can pause');
select is((pg_temp.schedule()).last_period, '2000-W01', 'pausing keeps the period');
select is((select count(*)::integer from public.due_tracking_runs(10)), 0, 'a paused schedule is never due');
select cadence from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','weekly',false);

insert into app_private.organization_quota_overrides(organization_id, daily_requests) values ('11111111-1111-4111-8111-111111111111', 1);
create temporary table quota_lease as select * from app_private.claim_measurement_tasks(1);
select is((select count(*)::integer from public.due_tracking_runs(10)), 0, 'an organization without quota left is not due');
delete from app_private.organization_quota_overrides;
select is((select count(*)::integer from public.due_tracking_runs(10)), 1, 'it is due again once quota is available');

select results_eq($$select cadence, last_period from public.set_tracking_schedule('11111111-1111-4111-8111-111111111111','user-a','daily',false)$$,
  $$select 'daily'::text, app_private.tracking_period('daily', clock_timestamp())$$, 'changing cadence starts at the current period');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"user-m","org_id":"clerk-a"}',true);
select is((select count(*)::integer from public.tracking_schedules), 1, 'a member reads their organization''s schedule');
select set_config('request.jwt.claims','{"sub":"user-b","org_id":"clerk-b"}',true);
select is((select count(*)::integer from public.tracking_schedules), 0, 'another tenant cannot read the schedule');
reset role;

select * from finish();
rollback;
