begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();

insert into public.organizations (id, clerk_organization_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'clerk-org-a', 'Organization A');
insert into app_private.memberships (organization_id, clerk_user_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'user-a', 'owner');
insert into public.brands (id, organization_id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Brand A');
insert into public.studies (id, organization_id, brand_id, name) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Study A');
insert into public.study_versions (id, organization_id, study_id, panel_version, method_version, definition) values
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', '1', '1', '{}');

select has_function('app_private', 'create_measurement_run', array['uuid','text','uuid','text','jsonb','jsonb'], 'transactional run creation command exists');
select has_function('public', 'create_measurement_run', array['uuid','text','uuid','text','jsonb','jsonb'], 'PostgREST-visible service RPC wrapper exists');
select ok(has_function_privilege('service_role', 'public.create_measurement_run(uuid,text,uuid,text,jsonb,jsonb)', 'EXECUTE'), 'service role may invoke the public RPC');
select ok(not has_function_privilege('authenticated', 'public.create_measurement_run(uuid,text,uuid,text,jsonb,jsonb)', 'EXECUTE'), 'browser role cannot invoke the public RPC');
select throws_ok(
  $$select * from app_private.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','bad','{}','{}')$$,
  'P0001', 'Invalid measurement plan', 'malformed plans fail closed'
);

-- Adversarial missing-field inputs must fail closed, not turn IF predicates into NULL.
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-version',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing policy version is rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-max-tasks',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing maxTasks is rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-max-questions',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing maxQuestions is rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','nonnumeric-max-questions',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":"lots","maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'nonnumeric policy bounds are rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-max-repetitions',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing maxRepetitions is rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-tasks',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing tasks are rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-targets',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'missing targets are rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','missing-repetition',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target"}],"tasks":[{"key":"k","targetKey":"target","questionId":"q1","questionText":"Question"}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement task', 'missing repetition is rejected');

create temporary table command_results (run_id uuid, created boolean);
insert into command_results select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','request-1',
 '{"runId":"candidate-one","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web","connectorId":"openai","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"candidate-one-key-1","targetKey":"openai-web","questionId":"q1","questionText":"Best tool?","repetition":1},{"key":"candidate-one-key-2","targetKey":"openai-web","questionId":"q1","questionText":"Best tool?","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb
);
select is((select count(*)::integer from public.measurement_runs where idempotency_key='request-1'), 1, 'ordinary command creates one durable run');
select is((select count(*)::integer from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id where r.idempotency_key='request-1'), 2, 'ordinary command creates exact frozen task count');
select is((select count(*)::integer from app_private.outbox_events o join public.measurement_runs r on r.id=o.run_id where r.idempotency_key='request-1'), 1, 'ordinary command creates one outbox event');
select is((select plan ->> 'runId' from public.measurement_runs where idempotency_key='request-1'), (select run_id::text from command_results), 'persisted plan uses the durable run ID');
select is((select plan -> 'tasks' -> 0 ->> 'key' from public.measurement_runs where idempotency_key='request-1'), (select task_key from public.measurement_tasks where run_id=(select run_id from command_results) order by repetition limit 1), 'persisted plan task key matches the database task key');
select is((select (plan -> 'tasks' -> 0 ->> 'key')::jsonb from public.measurement_runs where idempotency_key='request-1'), (select jsonb_build_array(id::text, 'openai-web', 'q1', 1) from public.measurement_runs where idempotency_key='request-1'), 'persisted task key follows planner JSON array convention with durable run ID');

-- Candidate run/task IDs change on every planner invocation but do not change logical request identity.
select is((select run_id from command_results), (select run_id from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','request-1',
 '{"runId":"candidate-two","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web","connectorId":"openai","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"candidate-two-key-x","targetKey":"openai-web","questionId":"q1","questionText":"Best tool?","repetition":1},{"key":"candidate-two-key-y","targetKey":"openai-web","questionId":"q1","questionText":"Best tool?","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)), 'retry with fresh candidate IDs returns original run');
select is((select count(*)::integer from public.measurement_runs where idempotency_key='request-1'), 1, 'retry adds no run');
select is((select count(*)::integer from app_private.outbox_events where run_id=(select run_id from command_results)), 1, 'retry adds no outbox event');

select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','request-1',
 '{"runId":"candidate-three","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web","connectorId":"openai","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"k1","targetKey":"openai-web","questionId":"q1","questionText":"Different effective question","repetition":1},{"key":"k2","targetKey":"openai-web","questionId":"q1","questionText":"Different effective question","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, '23505', 'Idempotency key reused with different request', 'same key with a different payload is rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-outsider','55555555-5555-4555-8555-555555555555','outsider',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, '42501', 'Organization membership required', 'non-member actor is denied');
select throws_ok($$select * from app_private.create_measurement_run(
 '99999999-9999-4999-8999-999999999999','user-a','55555555-5555-4555-8555-555555555555','unsupported-org',
 '{"runId":"candidate","organizationId":"99999999-9999-4999-8999-999999999999","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, '42501', 'Organization membership required', 'unsupported organization is denied');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','mismatched-org',
 '{"runId":"candidate","organizationId":"22222222-2222-4222-8222-222222222222","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Invalid measurement plan', 'plan organization must match trusted command context');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','too-many',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k1","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1},{"key":"k2","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":2}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":1,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Measurement work limit exceeded', 'oversized plan rejected');
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','bypass',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":1001,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'Work limit policy exceeds server ceiling', 'crafted policy cannot raise server hard ceiling');

create function pg_temp.fail_outbox() returns trigger language plpgsql as $$begin raise exception 'forced outbox failure'; end$$;
create trigger task2_force_outbox_failure before insert on app_private.outbox_events for each row execute function pg_temp.fail_outbox();
select throws_ok($$select * from app_private.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','rollback',
 '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web"}],"tasks":[{"key":"k","targetKey":"openai-web","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb)$$, 'P0001', 'forced outbox failure', 'outbox insertion failure aborts command');
drop trigger task2_force_outbox_failure on app_private.outbox_events;
select is((select count(*)::integer from public.measurement_runs where idempotency_key='rollback'), 0, 'failure after run/task writes leaves no run');
select is((select count(*)::integer from public.measurement_tasks where run_id not in (select id from public.measurement_runs)), 0, 'failed transaction leaves no orphan tasks');
select is((select count(*)::integer from app_private.outbox_events where run_id not in (select id from public.measurement_runs)), 0, 'failed transaction leaves no orphan outbox event');

set local role authenticated;
select throws_ok($$select * from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','direct','{}','{}')$$, '42501', null, 'browser role cannot invoke privileged public run command');
reset role;

set local role service_role;
select * from public.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','service-rpc',
 '{"runId":"candidate-service","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"openai-web","connectorId":"openai","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"candidate-service-key","targetKey":"openai-web","questionId":"q1","questionText":"Service boundary?","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb
);
reset role;
select is((select count(*)::integer from public.measurement_runs where idempotency_key='service-rpc'), 1, 'service role successfully calls the reachable public RPC wrapper');
select * from finish();
rollback;
