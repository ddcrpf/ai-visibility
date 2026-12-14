begin;

create extension if not exists pgtap with schema extensions;
-- Test helpers must remain callable after SET ROLE, including on a fresh replay DB.
grant usage on schema extensions to authenticated, anon;
set local search_path = public, extensions;
select no_plan();

select has_table('public', 'brands', 'brands are persisted');
select has_table('app_private', 'outbox_events', 'outbox is outside the exposed schema');
select is(
  (select relrowsecurity from pg_class where oid = 'public.brands'::regclass),
  true,
  'brand reads are protected by RLS'
);

insert into public.organizations (id, clerk_organization_id, name) values
  ('11111111-1111-4111-8111-111111111111', 'clerk-org-a', 'Organization A'),
  ('22222222-2222-4222-8222-222222222222', 'clerk-org-b', 'Organization B');

insert into app_private.memberships (organization_id, clerk_user_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'user-a', 'owner'),
  ('22222222-2222-4222-8222-222222222222', 'user-a', 'member');

insert into public.brands (id, organization_id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Brand A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Brand B');

insert into public.studies (id, organization_id, brand_id, name) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Study A'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Study B');
insert into public.study_versions (id, organization_id, study_id, panel_version, method_version, definition) values
  ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333', '1', '1', '{}'),
  ('66666666-6666-4666-8666-666666666666', '22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444444', '1', '1', '{}');
insert into public.measurement_runs (id, organization_id, study_version_id, requested_by, idempotency_key, request_hash, task_limit, plan) values
  ('77777777-7777-4777-8777-777777777777', '11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-555555555555', 'user-a', 'request-a', repeat('a', 64), 2, '{}'),
  ('88888888-8888-4888-8888-888888888888', '22222222-2222-4222-8222-222222222222', '66666666-6666-4666-8666-666666666666', 'user-a', 'request-b', repeat('b', 64), 2, '{}');
insert into public.measurement_tasks (organization_id, run_id, task_key, target_key, question_id, repetition, input) values
  ('11111111-1111-4111-8111-111111111111', '77777777-7777-4777-8777-777777777777', 'task-1', 'target', 'q-1', 1, '{}'),
  ('22222222-2222-4222-8222-222222222222', '88888888-8888-4888-8888-888888888888', 'task-1', 'target', 'q-1', 1, '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"clerk-org-a"}', true);
select results_eq('select name from public.brands order by name', array['Brand A'::text], 'active organization A sees only its brand');
select results_eq('select name from public.organizations', array['Organization A'::text], 'organization rows are tenant scoped');
select results_eq('select name from public.studies', array['Study A'::text], 'studies are tenant scoped');
select results_eq('select count(*)::integer from public.study_versions', array[1], 'versions are tenant scoped');
select results_eq('select count(*)::integer from public.measurement_runs', array[1], 'runs are tenant scoped');
select results_eq('select count(*)::integer from public.measurement_tasks', array[1], 'tasks are tenant scoped');
select throws_ok($$insert into public.brands (organization_id, name) values ('11111111-1111-4111-8111-111111111111', 'Browser write')$$, '42501', null, 'authenticated users cannot write directly');
select throws_ok('select * from app_private.memberships', '42501', null, 'membership projection is private');
select throws_ok('select * from app_private.outbox_events', '42501', null, 'outbox is private');

select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"clerk-org-b"}', true);
select results_eq('select name from public.brands order by name', array['Brand B'::text], 'a member of both organizations sees only the active one');

select set_config('request.jwt.claims', '{"sub":"user-b","org_id":"clerk-org-a"}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'an unprojected user cannot read an organization');

select set_config('request.jwt.claims', '{"sub":"user-a","o":{"id":"clerk-org-a"}}', true);
select results_eq('select name from public.brands', array['Brand A'::text], 'compact Clerk v2 organization claim is supported');
select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"clerk-org-a","o":{"id":"clerk-org-b"}}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'conflicting active organization claims fail closed');
select set_config('request.jwt.claims', '{"sub":"user-a","user_metadata":{"org_id":"clerk-org-a"}}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'user-editable metadata grants no organization access');
select set_config('request.jwt.claims', '{"org_id":"clerk-org-a"}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'missing subject denies access');
select set_config('request.jwt.claims', '{}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'missing identity denies access');

reset role;
update app_private.memberships set active = false where organization_id = '11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"clerk-org-a"}', true);
select results_eq('select count(*)::integer from public.brands', array[0], 'revoked membership denies a previously valid claim');
reset role;
set local role anon;
select throws_ok('select * from public.brands', '42501', null, 'anonymous role has no table access');

reset role;
select throws_ok(
  $$insert into public.studies (organization_id, brand_id, name) values ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Cross-tenant study')$$,
  '23503'
);

select throws_ok($$insert into public.study_versions (organization_id, study_id, panel_version, method_version, definition) values ('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444', '1', '1', '{}')$$, '23503', null, 'cross-tenant study/version link rejected');
select throws_ok($$insert into public.measurement_runs (organization_id, study_version_id, requested_by, idempotency_key, request_hash, task_limit, plan) values ('11111111-1111-4111-8111-111111111111', '66666666-6666-4666-8666-666666666666', 'user-a', 'cross-tenant', repeat('c',64), 1, '{}')$$, '23503', null, 'cross-tenant version/run link rejected');
select throws_ok($$insert into public.measurement_tasks (organization_id, run_id, task_key, target_key, question_id, repetition, input) values ('11111111-1111-4111-8111-111111111111', '88888888-8888-4888-8888-888888888888', 'cross-tenant', 'target', 'q', 1, '{}')$$, '23503', null, 'cross-tenant run/task link rejected');
select throws_ok($$insert into app_private.outbox_events (organization_id, run_id, event_type, payload) values ('11111111-1111-4111-8111-111111111111', '88888888-8888-4888-8888-888888888888', 'requested', '{}')$$, '23503', null, 'cross-tenant run/outbox link rejected');
select throws_ok($$update public.study_versions set panel_version = 'changed' where id = '55555555-5555-4555-8555-555555555555'$$, '55000', 'Study versions are immutable', 'study version updates are rejected even for a privileged writer');
select throws_ok($$delete from public.study_versions where id = '55555555-5555-4555-8555-555555555555'$$, '55000', 'Study versions are immutable', 'study version deletes cannot silently erase a baseline');
select throws_ok($$insert into public.measurement_runs (organization_id, study_version_id, requested_by, idempotency_key, request_hash, task_limit, plan) values ('11111111-1111-4111-8111-111111111111', '55555555-5555-4555-8555-555555555555', 'user-a', 'request-a', repeat('a',64), 1, '{}')$$, '23505', null, 'run idempotency key is unique inside its tenant');
select lives_ok($$insert into public.measurement_runs (organization_id, study_version_id, requested_by, idempotency_key, request_hash, task_limit, plan) values ('22222222-2222-4222-8222-222222222222', '66666666-6666-4666-8666-666666666666', 'user-a', 'request-a', repeat('b',64), 1, '{}')$$, 'different tenants can reuse the same client key');
select throws_ok($$insert into public.measurement_tasks (organization_id, run_id, task_key, target_key, question_id, repetition, input) values ('11111111-1111-4111-8111-111111111111', '77777777-7777-4777-8777-777777777777', 'task-1', 'target', 'q-1', 1, '{}')$$, '23505', null, 'logical task key cannot be duplicated within a run');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.organizations'::regclass, 'public.brands'::regclass, 'public.studies'::regclass, 'public.study_versions'::regclass, 'public.measurement_runs'::regclass, 'public.measurement_tasks'::regclass)), 'all exposed application tables have RLS');
select ok(not has_table_privilege('authenticated', 'public.measurement_runs', 'TRUNCATE'), 'authenticated users cannot bypass RLS through truncate');
select ok(not has_function_privilege('anon', 'app_private.is_active_member(uuid)', 'EXECUTE'), 'anonymous callers cannot execute membership predicate');
select is((select proconfig[1] from pg_proc where oid = 'app_private.is_active_member(uuid)'::regprocedure), 'search_path=""', 'security definer has a fixed empty search path');

select * from finish();
rollback;
