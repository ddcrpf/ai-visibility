begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();

select has_column('public', 'measurement_tasks', 'lease_token', 'tasks carry a fencing token');
select has_column('public', 'measurement_tasks', 'provider_key', 'tasks persist their provider concurrency key');
select has_column('public', 'measurement_tasks', 'max_attempts', 'tasks have a finite retry cap');
select has_column('public', 'measurement_tasks', 'deadline_at', 'tasks have a fixed dispatch deadline');
select has_column('public', 'measurement_runs', 'cancel_requested_at', 'runs persist cooperative cancellation');
select has_function('app_private', 'claim_measurement_tasks', array['integer'], 'workers claim tasks through the restricted database command');
select has_function('app_private', 'finish_measurement_task', array['uuid','uuid','jsonb'], 'completion is fenced by the current lease token');
select has_function('app_private', 'fail_measurement_task', array['uuid','uuid','text','integer'], 'retry and terminal failure are bounded');
select has_function('app_private', 'cancel_measurement_run', array['uuid','uuid'], 'run cancellation is an atomic command');
select has_function('app_private', 'reconcile_measurement_work', array['integer'], 'expired leases and stalled runs can be reconciled');
select has_function('public', 'claim_measurement_tasks', array['integer'], 'task claims are reachable through PostgREST');
select ok(has_function_privilege('service_role', 'public.claim_measurement_tasks(integer)', 'EXECUTE'), 'server role can claim through the public worker RPC');
select ok(not has_function_privilege('authenticated', 'app_private.claim_measurement_tasks(integer)', 'EXECUTE'), 'browser role cannot claim worker tasks');
select ok(not has_function_privilege('authenticated', 'public.claim_measurement_tasks(integer)', 'EXECUTE'), 'browser role cannot reach the worker RPC');
select ok(not has_table_privilege('service_role', 'public.measurement_tasks', 'UPDATE'), 'service role cannot bypass bounded task transitions with direct updates');
select results_eq(
  'select global_concurrency, provider_concurrency, tenant_concurrency, run_concurrency from app_private.worker_limits',
  $$values (16, 8, 3, 2)$$,
  'default caps allow 8 calls per provider, 16 overall, with tenant and run caps unchanged');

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
update app_private.worker_limits set global_concurrency=4, provider_concurrency=1, tenant_concurrency=2, run_concurrency=1, lease_seconds=30, max_attempts=3 where singleton;

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','lease-run',
 '{"runId":"candidate-a","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"fake-provider","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1},{"key":"k2","targetKey":"target","questionId":"q1","questionText":"Question 2","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
select is((select dispatch_budget from public.measurement_runs where idempotency_key='lease-run'),
  (select task_limit * 3 from public.measurement_runs where idempotency_key='lease-run'),
  'new runs initialize bounded retry budget from their actual task limit');
select * from public.create_measurement_run('22222222-2222-4222-8222-222222222222','user-b','66666666-6666-4666-8666-666666666666','tenant-b-run',
 '{"runId":"candidate-b","organizationId":"22222222-2222-4222-8222-222222222222","studyVersionId":"66666666-6666-4666-8666-666666666666","market":"US","language":"en","targets":[{"key":"target","connectorId":"fake-provider","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
update public.measurement_tasks set available_at=clock_timestamp()+interval '1 day'
where run_id=(select id from public.measurement_runs where idempotency_key='tenant-b-run');

create temporary table first_claim as select * from app_private.claim_measurement_tasks(100);
select is((select count(*)::integer from first_claim), 1, 'provider and per-run caps limit the first claim batch');
create temporary table second_claim as select * from app_private.claim_measurement_tasks(100);
select is((select count(*)::integer from second_claim), 0, 'second worker cannot exceed active provider or run caps');
create temporary table old_fence as select task_id, lease_token from first_claim;
update public.measurement_tasks set lease_expires_at=clock_timestamp()-interval '1 second' where id=(select task_id from old_fence);
select is((select recovered_tasks from app_private.reconcile_measurement_work(10)), 1, 'expired task lease is recovered');
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where id=(select task_id from old_fence);
create temporary table replacement_claim as select * from app_private.claim_measurement_tasks(10) where run_id=(select run_id from public.measurement_runs where idempotency_key='lease-run');
select is((select count(*)::integer from replacement_claim), 1, 'recovered task can be claimed again');
select is(app_private.finish_measurement_task((select task_id from old_fence),(select lease_token from old_fence),'{}'), false, 'stale worker completion is rejected by fencing token');
select is(app_private.finish_measurement_task((select task_id from replacement_claim),(select lease_token from replacement_claim),'{}'), true, 'current fenced worker completion succeeds');
select is(app_private.finish_measurement_task((select task_id from replacement_claim),(select lease_token from replacement_claim),'{}'), true, 'repeated terminal completion is idempotent for the same fence');
create temporary table rest_claim as select * from app_private.claim_measurement_tasks(10);
select is((select count(*)::integer from rest_claim), 1, 'remaining eligible task can be claimed after completion releases caps');
select is(app_private.finish_measurement_task((select task_id from rest_claim),(select lease_token from rest_claim),'{}'), true, 'remaining task completes');
select is((select status from public.measurement_runs where idempotency_key='tenant-b-run'), 'queued', 'other tenant run remains queued');

update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second'
where run_id=(select id from public.measurement_runs where idempotency_key='tenant-b-run');
create temporary table tenant_claim as select * from app_private.claim_measurement_tasks(10);
select is((select count(*)::integer from tenant_claim), 1, 'different tenant retains its own bounded provider slot');
select is((select organization_id from tenant_claim), '22222222-2222-4222-8222-222222222222'::uuid, 'claim belongs to the expected tenant');
select is(app_private.fail_measurement_task((select task_id from tenant_claim),(select lease_token from tenant_claim),'test-retry',0), true, 'current attempt can be failed and scheduled for retry');
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where run_id=(select run_id from public.measurement_runs where idempotency_key='tenant-b-run');
create temporary table retry_one as select * from app_private.claim_measurement_tasks(10);
select is((select attempts from retry_one), 2, 'retry attempt increments the durable dispatch budget');
select is(app_private.fail_measurement_task((select task_id from retry_one),(select lease_token from retry_one),'test-retry',0), true, 'second attempt schedules the final permitted retry');
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where run_id=(select run_id from public.measurement_runs where idempotency_key='tenant-b-run');
create temporary table retry_two as select * from app_private.claim_measurement_tasks(10);
select is((select attempts from retry_two), 3, 'third dispatch is the configured maximum');
select is(app_private.fail_measurement_task((select task_id from retry_two),(select lease_token from retry_two),'test-retry',0), true, 'max-attempt task is made terminal');
select is(app_private.fail_measurement_task((select task_id from retry_two),(select lease_token from retry_two),'test-retry',0), true, 'repeated terminal failure is idempotent for the same fence');
select is((select status from public.measurement_tasks where id=(select task_id from retry_two)), 'failed', 'retry cap closes without another dispatch');
select is((select status from public.measurement_runs where idempotency_key='tenant-b-run'), 'failed', 'a run with no successful tasks closes failed rather than partial');

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','permanent-run',
 '{"runId":"candidate-permanent","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"auth-provider","connectorVersion":"1"}],"tasks":[{"key":"p1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
create temporary table permanent_claim as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='permanent-run');
select is(app_private.fail_measurement_task((select task_id from permanent_claim),(select lease_token from permanent_claim),'authentication',0), true, 'authentication failure is accepted as terminal');
select is((select status from public.measurement_tasks where id=(select task_id from permanent_claim)), 'failed', 'permanent auth failure does not retry');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10) where run_id=(select run_id from permanent_claim)), 0, 'permanent failure dispatches no subsequent attempt');

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','budget-run',
 '{"runId":"candidate-budget","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"budget-provider","connectorVersion":"1"}],"tasks":[{"key":"b1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1},{"key":"b2","targetKey":"target","questionId":"q2","questionText":"Question 2","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
update public.measurement_runs set dispatch_budget=1 where idempotency_key='budget-run';
update app_private.worker_limits set global_concurrency=4,provider_concurrency=4,tenant_concurrency=4,run_concurrency=4 where singleton;
create temporary table budget_claim as select * from app_private.claim_measurement_tasks(100)
  where run_id=(select id from public.measurement_runs where idempotency_key='budget-run');
select is((select count(*)::integer from budget_claim), 1, 'a claim batch cannot exceed remaining per-run dispatch budget');
update public.measurement_tasks set status='cancelled',lease_token=null,lease_expires_at=null
  where run_id=(select id from public.measurement_runs where idempotency_key='budget-run');
update app_private.worker_limits set run_concurrency=1 where singleton;

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','cancel-run',
 '{"runId":"candidate-c","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"fake-provider","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1},{"key":"k2","targetKey":"target","questionId":"q1","questionText":"Question 2","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
create temporary table inflight as select * from app_private.claim_measurement_tasks(10);
select is((select count(*)::integer from inflight), 1, 'second run task enters flight');
select is(app_private.cancel_measurement_run((select run_id from inflight),'11111111-1111-4111-8111-111111111111'), true, 'run cancellation is accepted');
select is((select count(*)::integer from public.measurement_tasks where run_id=(select run_id from inflight) and status='cancelled'), 1, 'cancellation prevents queued work from dispatching');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10) where run_id=(select run_id from inflight)), 0, 'cancelled run accepts no new claims');
select is(app_private.finish_measurement_task((select task_id from inflight),(select lease_token from inflight),'{}'), true, 'in-flight work may finish safely after cancellation');
select is((select status from public.measurement_runs where id=(select run_id from inflight)), 'cancelled', 'run closes after all in-flight work settles');
select is(app_private.cancel_measurement_run((select run_id from inflight),'11111111-1111-4111-8111-111111111111'), true, 'repeated cancellation is idempotent');

update app_private.outbox_events set status='sent' where status='pending';
select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','outbox-run',
 '{"runId":"candidate-d","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"fake-provider","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
create temporary table outbox_claim as select * from app_private.claim_measurement_outbox(10);
select is((select count(*)::integer from outbox_claim), 1, 'only actionable pending outbox work is leased');
update app_private.outbox_events set lease_expires_at=clock_timestamp()-interval '1 second' where id=(select event_id from outbox_claim limit 1);
select is((select recovered_outbox from app_private.reconcile_measurement_work(10)), 1, 'expired outbox lease is recovered for redelivery');
update app_private.outbox_events set available_at=clock_timestamp()-interval '1 second' where id=(select event_id from outbox_claim limit 1);
create temporary table outbox_replacement as select * from app_private.claim_measurement_outbox(10);
select is((select count(*)::integer from outbox_replacement), 1, 'recovered outbox event is claimable again');
select is(app_private.acknowledge_measurement_outbox((select event_id from outbox_claim limit 1),(select lease_token from outbox_claim limit 1)), false, 'stale outbox acknowledgement is rejected');
select is(app_private.acknowledge_measurement_outbox((select event_id from outbox_replacement limit 1),(select lease_token from outbox_replacement limit 1)), true, 'current outbox lease can be acknowledged');
select is(app_private.acknowledge_measurement_outbox((select event_id from outbox_replacement limit 1),(select lease_token from outbox_replacement limit 1)), true, 'outbox acknowledgement is idempotent for its lease');
select is((select status from app_private.outbox_events where id=(select event_id from outbox_replacement limit 1)), 'sent', 'outbox acknowledgement is durable');

select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','outbox-stalled-run',
 '{"runId":"candidate-stalled","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"fake-provider","connectorVersion":"1"}],"tasks":[{"key":"k1","targetKey":"target","questionId":"q1","questionText":"Question 1","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
update app_private.outbox_events set max_attempts=1 where run_id=(select id from public.measurement_runs where idempotency_key='outbox-stalled-run');
update app_private.worker_limits set global_concurrency=1,outbox_max_attempts=1 where singleton;
create temporary table outbox_terminal as select * from app_private.claim_measurement_outbox(10)
  where run_id=(select id from public.measurement_runs where idempotency_key='outbox-stalled-run');
select is(app_private.fail_measurement_outbox((select event_id from outbox_terminal),(select lease_token from outbox_terminal)), true, 'last outbox delivery failure is terminal');
select is((select stalled_runs from app_private.reconcile_measurement_work(10)), 1, 'reconciliation emits one actionable signal for exhausted outbox delivery');
select ok((select stalled_at is not null and stalled_reason is not null and status='failed' from public.measurement_runs where idempotency_key='outbox-stalled-run'), 'exhausted outbox does not leave an active unsignaled run');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"user-b","org_id":"clerk-b"}',true);
select is((select count(*)::integer from public.measurement_tasks where organization_id='11111111-1111-4111-8111-111111111111'), 0, 'tenant B cannot read tenant A tasks through RLS');
reset role;

select * from finish();
rollback;
