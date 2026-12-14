begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into public.organizations (id, clerk_organization_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'clerk-labels', 'Labels Org');
insert into app_private.memberships (organization_id, clerk_user_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'labels-user', 'owner');
insert into public.brands (id, organization_id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Brand');
insert into public.studies (id, organization_id, brand_id, name) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Study');
insert into public.study_versions (id, organization_id, study_id, panel_version, method_version, definition) values
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', '1', '1', '{}');

select app_private.create_measurement_run('11111111-1111-4111-8111-111111111111', 'labels-user',
  '55555555-5555-4555-8555-555555555555', 'labels-1',
  '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111",
    "studyVersionId":"55555555-5555-4555-8555-555555555555","market":"IN","language":"en","targets":[{"key":"target"}],
    "tasks":[{"key":"a","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1},
             {"key":"b","targetKey":"target","questionId":"q2","questionText":"Question","repetition":1}]}',
  '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":1}');

create temporary table labelled as select id from public.measurement_tasks order by question_id limit 1;
create temporary table unobserved as select id from public.measurement_tasks order by question_id desc limit 1;
insert into public.measurement_task_attempts(task_id, attempt, lease_token, outcome)
  select id, 1, '99999999-9999-4999-8999-999999999999', 'completed' from labelled;
insert into public.measurement_observations(task_id, attempt, observation) select id, 1, '{"answerText":"A"}' from labelled;

select has_table('public', 'measurement_answer_labels', 'answer labels are stored');
select ok((select relrowsecurity from pg_class where oid = 'public.measurement_answer_labels'::regclass), 'row level security is on');
select ok(has_function_privilege('service_role', 'public.record_answer_labels(uuid,text,text,jsonb)', 'EXECUTE'), 'the server role records labels');
select ok(not has_function_privilege('authenticated', 'public.record_answer_labels(uuid,text,text,jsonb)', 'EXECUTE'), 'the browser role cannot record labels');
select ok(not has_function_privilege('anon', 'public.record_answer_labels(uuid,text,text,jsonb)', 'EXECUTE'), 'the anonymous role cannot record labels');
select ok(not has_table_privilege('authenticated', 'public.measurement_answer_labels', 'SELECT'), 'the browser role cannot read labels');

select ok(public.record_answer_labels((select id from labelled), 'labels-v1', 'judge-a', '{"answerType":"answer"}'), 'a first label is recorded');
select ok(not public.record_answer_labels((select id from labelled), 'labels-v1', 'judge-b', '{"answerType":"refusal"}'), 'a second label for the same version is ignored');
select is((select model from public.measurement_answer_labels where labels_version = 'labels-v1'), 'judge-a', 'the first label is kept');
select ok(public.record_answer_labels((select id from labelled), 'labels-v2', 'judge-b', '{"answerType":"answer"}'), 'a new labels version gets its own row');
select throws_ok($$select public.record_answer_labels((select id from unobserved), 'labels-v1', 'judge-a', '{}')$$,
  'P0002', 'Unknown observation', 'a task without an observation cannot be labelled');
select throws_ok($$select public.record_answer_labels((select id from labelled), 'labels-v3', 'judge-a', '[]')$$,
  '22023', 'Invalid answer labels', 'labels must be an object');

select * from finish();
rollback;
