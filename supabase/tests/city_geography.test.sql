begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into public.organizations (id, clerk_organization_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'clerk-geo', 'Geo Org');
insert into app_private.memberships (organization_id, clerk_user_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'geo-user', 'owner');
insert into public.brands (id, organization_id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Brand');
insert into public.studies (id, organization_id, brand_id, name) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Study');
insert into public.study_versions (id, organization_id, study_id, panel_version, method_version, definition) values
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', '1', '1', '{}');

create temporary table geo_plan(name text primary key, plan jsonb);
insert into geo_plan values ('base', '{"runId":"candidate","organizationId":"11111111-1111-4111-8111-111111111111",
  "studyVersionId":"55555555-5555-4555-8555-555555555555","market":"IN","language":"en","cities":["delhi","mumbai"],
  "targets":[{"key":"target"}],
  "tasks":[{"key":"a","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1,"city":"delhi"},
           {"key":"b","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1,"city":"mumbai"}]}');
create temporary table geo_policy as select '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":1}'::jsonb as policy;

create function pg_temp.create_run(p_key text, p_plan jsonb) returns uuid language sql as $$
  select run_id from app_private.create_measurement_run('11111111-1111-4111-8111-111111111111', 'geo-user',
    '55555555-5555-4555-8555-555555555555', p_key, p_plan, (select policy from geo_policy))
$$;

select has_column('public', 'measurement_tasks', 'city', 'tasks carry a city');
select ok(app_private.is_launch_city('bengaluru') and not app_private.is_launch_city('paris') and not app_private.is_launch_city(null),
  'only launch-list cities are accepted');

-- One task per city: the city is in the key, the column and the task input.
select lives_ok($$select pg_temp.create_run('geo-1', (select plan from geo_plan where name = 'base'))$$, 'a two-city plan is accepted');
select results_eq(
  $$select city, task_key like '%,"' || city || '"]', input from public.measurement_tasks order by city$$,
  $$values ('delhi'::text, true, '{"city":"delhi","questionText":"Question"}'::jsonb),
           ('mumbai'::text, true, '{"city":"mumbai","questionText":"Question"}'::jsonb)$$,
  'tasks persist their city in the column, the key and the input');
select is(pg_temp.create_run('geo-1', (select plan from geo_plan where name = 'base')),
  (select id from public.measurement_runs where idempotency_key = 'geo-1'), 'an identical retry returns the same run');
select throws_ok(
  $$select pg_temp.create_run('geo-1', jsonb_set(jsonb_set((select plan from geo_plan where name = 'base'),
    '{cities}', '["delhi","pune"]'), '{tasks,1,city}', '"pune"'))$$,
  '23505', null, 'the same key with other cities is an idempotency conflict');
select is((select dispatch_budget from public.measurement_runs where idempotency_key = 'geo-1'), 30, 'dispatch budget stays task_limit x 3');

-- Invalid city plans fail closed.
select throws_ok($$select pg_temp.create_run('geo-us', jsonb_set((select plan from geo_plan where name = 'base'), '{market}', '"US"'))$$,
  'P0001', 'Invalid measurement plan', 'cities are only valid in market IN');
select throws_ok($$select pg_temp.create_run('geo-unknown', jsonb_set((select plan from geo_plan where name = 'base'), '{cities}', '["delhi","paris"]'))$$,
  'P0001', 'Invalid measurement plan', 'unknown cities are rejected');
select throws_ok($$select pg_temp.create_run('geo-dup', jsonb_set((select plan from geo_plan where name = 'base'), '{cities}', '["delhi","delhi"]'))$$,
  'P0001', 'Invalid measurement plan', 'duplicate cities are rejected');
select throws_ok($$select pg_temp.create_run('geo-off-list', jsonb_set((select plan from geo_plan where name = 'base'), '{tasks,1,city}', '"pune"'))$$,
  'P0001', 'Invalid measurement task', 'a task city outside the plan cities is rejected');
select throws_ok($$select pg_temp.create_run('geo-missing', (select plan from geo_plan where name = 'base') #- '{tasks,1,city}')$$,
  'P0001', 'Invalid measurement task', 'a city plan task without a city is rejected');
select throws_ok($$select pg_temp.create_run('geo-legacy-city', (select plan from geo_plan where name = 'base') - 'cities')$$,
  'P0001', 'Invalid measurement task', 'a task city without plan cities is rejected');
select throws_ok($$select pg_temp.create_run('geo-same-city', jsonb_set((select plan from geo_plan where name = 'base'), '{tasks,1,city}', '"delhi"'))$$,
  'P0001', 'Duplicate logical measurement task', 'two tasks for the same city are duplicates');
select throws_ok($$update public.measurement_tasks set city = 'paris'$$, '23514', null, 'the task city column only holds launch cities');

-- Study definitions: cities are optional, and when present must be a valid IN selection.
create temporary table geo_definition as select '{"brand":{"id":"b","name":"B","aliases":[]},"competitors":[],
  "questions":[{"id":"q1","text":"Q","intentId":"q1","kind":"discovery"}],"market":"IN","language":"en","repetitions":1,
  "targetKeys":["t"],"cities":["delhi","mumbai","bengaluru"]}'::jsonb as definition;
select ok(app_private.is_valid_study_definition((select definition from geo_definition)), 'a three-city IN definition is valid');
select ok(app_private.is_valid_study_definition((select definition - 'cities' from geo_definition)), 'definitions without cities stay valid');
select ok(not app_private.is_valid_study_definition((select jsonb_set(definition, '{market}', '"US"') from geo_definition)), 'cities need market IN');
select ok(not app_private.is_valid_study_definition((select jsonb_set(definition, '{cities}', '[]') from geo_definition)), 'cities cannot be empty');
select ok(not app_private.is_valid_study_definition((select jsonb_set(definition, '{cities}',
  '["delhi","mumbai","bengaluru","hyderabad","chennai","kolkata","pune","delhi"]') from geo_definition)), 'at most seven distinct cities');

select * from finish();
rollback;
