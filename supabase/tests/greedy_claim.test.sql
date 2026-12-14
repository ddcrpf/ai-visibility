begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into public.organizations(id, clerk_organization_id, name) values
 ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A'),
 ('22222222-2222-4222-8222-222222222222','clerk-b','Tenant B');
insert into app_private.memberships(organization_id, clerk_user_id, role) values
 ('11111111-1111-4111-8111-111111111111','user-a','owner'),
 ('22222222-2222-4222-8222-222222222222','user-b','owner');
insert into public.brands(id, organization_id, name) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','B');
insert into public.studies(id, organization_id, brand_id, name) values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A'),
 ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{}'),
 ('66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','1','1','{}');

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','greedy-a',
 '{"runId":"greedy-a","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"provider-1","connectorVersion":"1"}],"tasks":[{"key":"a1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1},{"key":"a2","targetKey":"target","questionId":"q2","questionText":"Question 2","repetition":1},{"key":"a3","targetKey":"target","questionId":"q3","questionText":"Question 3","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":1}'::jsonb);
select * from public.create_measurement_run('22222222-2222-4222-8222-222222222222','user-b','66666666-6666-4666-8666-666666666666','greedy-b',
 '{"runId":"greedy-b","organizationId":"22222222-2222-4222-8222-222222222222","studyVersionId":"66666666-6666-4666-8666-666666666666","market":"US","language":"en","targets":[{"key":"target","connectorId":"provider-1","connectorVersion":"1"}],"tasks":[{"key":"b1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":1}'::jsonb);
-- Run A's tasks queue first; run B's single task queues after them.
update public.measurement_tasks set available_at = clock_timestamp() - interval '2 seconds' where organization_id='11111111-1111-4111-8111-111111111111';
update public.measurement_tasks set available_at = clock_timestamp() - interval '1 second' where organization_id='22222222-2222-4222-8222-222222222222';
update app_private.worker_limits set global_concurrency=3, provider_concurrency=3, tenant_concurrency=3, run_concurrency=1 where singleton;

create temporary table first_claim as select * from app_private.claim_measurement_tasks(1);
select is((select run_id from first_claim), (select id from public.measurement_runs where idempotency_key='greedy-a'), 'the oldest queued task is claimed first');
create temporary table second_claim as select * from app_private.claim_measurement_tasks(1);
select is((select run_id from second_claim), (select id from public.measurement_runs where idempotency_key='greedy-b'),
  'a run at its cap does not block a later run''s claimable task');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10)), 0, 'nothing else fits the run cap');

update app_private.worker_limits set run_concurrency=3 where singleton;
select is((select count(*)::integer from app_private.claim_measurement_tasks(10)), 1, 'a batch stops at the global cap');
select is((select count(*)::integer from public.measurement_tasks where status='leased'), 3, 'three tasks are in flight under a global cap of 3');

update app_private.worker_limits set global_concurrency=10, provider_concurrency=3 where singleton;
select is((select count(*)::integer from app_private.claim_measurement_tasks(10)), 0, 'the provider cap still binds when global slots are free');

update app_private.worker_limits set provider_concurrency=10 where singleton;
insert into app_private.organization_quota_overrides(organization_id, daily_requests, monthly_requests)
  values ('11111111-1111-4111-8111-111111111111', 2, 2000);
select is((select count(*)::integer from app_private.claim_measurement_tasks(10)), 0, 'organization quota caps the batch, counting active leases');
update app_private.organization_quota_overrides set daily_requests=3 where organization_id='11111111-1111-4111-8111-111111111111';
select is((select count(*)::integer from app_private.claim_measurement_tasks(10)), 1, 'the last task fits once the quota allows it');

select * from finish();
rollback;
