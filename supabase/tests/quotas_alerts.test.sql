begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();
set constraints all immediate;

-- Shape, defaults, validation and privileges.
select has_table('app_private', 'quota_policy', 'quota policy is durable');
select has_table('app_private', 'organization_quota_overrides', 'per-organization overrides are durable');
select has_table('app_private', 'operational_alerts', 'operational alerts are durable');
select has_function('app_private', 'organization_request_usage', array['uuid','timestamptz'], 'usage is computed in the database');
select is((select daily_requests from app_private.quota_policy), 200, 'default daily request quota');
select is((select monthly_requests from app_private.quota_policy), 2000, 'default monthly request quota');
select is((select warn_ratio from app_private.quota_policy), 0.8, 'default warning ratio');
select throws_ok($$update app_private.quota_policy set daily_requests=0$$, '23514', null, 'daily quota must be positive');
select throws_ok($$update app_private.quota_policy set warn_ratio=1.5$$, '23514', null, 'warning ratio is at most 1');
select throws_ok($$update app_private.quota_policy set warn_ratio=0$$, '23514', null, 'warning ratio is above 0');
select ok(not has_table_privilege('authenticated', 'app_private.operational_alerts', 'SELECT'), 'browser role cannot read alerts');
select ok(not has_table_privilege('anon', 'app_private.operational_alerts', 'SELECT'), 'anonymous role cannot read alerts');
select ok(not has_table_privilege('authenticated', 'app_private.quota_policy', 'SELECT'), 'browser role cannot read quota policy');
select ok(not has_table_privilege('service_role', 'app_private.quota_policy', 'UPDATE'), 'server role cannot change quota policy');
select ok(not has_table_privilege('service_role', 'app_private.organization_quota_overrides', 'INSERT'), 'server role cannot write overrides');
select ok(not has_table_privilege('service_role', 'app_private.operational_alerts', 'INSERT'), 'server role cannot write alerts directly');
select ok(has_function_privilege('service_role', 'public.evaluate_operational_alerts()', 'EXECUTE'), 'server role evaluates alerts through the public RPC');
select ok(not has_function_privilege('authenticated', 'public.evaluate_operational_alerts()', 'EXECUTE'), 'browser role cannot evaluate alerts');
select ok(not has_function_privilege('anon', 'app_private.evaluate_operational_alerts()', 'EXECUTE'), 'anonymous role cannot reach private evaluation');

insert into public.organizations(id, clerk_organization_id, name) values
 ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A'),('22222222-2222-4222-8222-222222222222','clerk-b','Tenant B');
insert into app_private.memberships(organization_id, clerk_user_id, role) values
 ('11111111-1111-4111-8111-111111111111','user-a','owner'),('22222222-2222-4222-8222-222222222222','user-b','owner');
insert into public.brands(id, organization_id, name) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','B');
insert into public.studies(id, organization_id, brand_id, name) values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A'),
 ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{}'),
 ('66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444','1','1','{}');
update app_private.worker_limits set global_concurrency=100, provider_concurrency=100, tenant_concurrency=100, run_concurrency=100, lease_seconds=60, max_attempts=3 where singleton;

create function pg_temp.new_run(p_org text, p_key text, p_tasks integer, p_connector text default 'fake') returns uuid language plpgsql as $$
declare v_id uuid; v_actor text; v_version text;
begin
  v_actor := case p_org when 'a' then 'user-a' when 'b' then 'user-b' else 'user-c' end;
  v_version := case p_org when 'a' then '55555555-5555-4555-8555-555555555555' when 'b' then '66666666-6666-4666-8666-666666666666'
    else '99999999-9999-4999-8999-999999999999' end;
  select run_id into v_id from public.create_measurement_run(pg_temp.org(p_org),v_actor,v_version::uuid,p_key,
    jsonb_build_object('runId',p_key,'organizationId',pg_temp.org(p_org),'studyVersionId',v_version,
      'market','US','language','en','targets',jsonb_build_array(jsonb_build_object('key','t','connectorId',p_connector,'connectorVersion','1')),
      'tasks',(select jsonb_agg(jsonb_build_object('key','k'||i,'targetKey','t','questionId','q'||i,'questionText','Q'||i,'repetition',1)) from generate_series(1,p_tasks) i)),
    '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
  return v_id;
end $$;
create function pg_temp.org(p text) returns uuid language sql as $$
  select case p when 'a' then '11111111-1111-4111-8111-111111111111'::uuid when 'b' then '22222222-2222-4222-8222-222222222222'::uuid
    else '77777777-7777-4777-8777-777777777777'::uuid end
$$;
create function pg_temp.today() returns timestamptz language sql as $$
  select date_trunc('day', clock_timestamp() at time zone 'UTC') at time zone 'UTC'
$$;
create function pg_temp.complete(p_task uuid, p_requests integer) returns boolean language sql as $$
  select app_private.settle_measurement_attempt(t.id,t.lease_token,t.attempts,'completed',null,null,'{}',jsonb_build_object('requests',p_requests),'{"answerText":"ok"}')
  from public.measurement_tasks t where t.id=p_task
$$;
create function pg_temp.fail(p_task uuid, p_requests integer) returns boolean language sql as $$
  select app_private.settle_measurement_attempt(t.id,t.lease_token,t.attempts,'failed','timeout',0,'{}',jsonb_build_object('requests',p_requests),null)
  from public.measurement_tasks t where t.id=p_task
$$;
create function pg_temp.open_alerts(p_kind text) returns integer language sql as $$
  select count(*)::integer from app_private.operational_alerts where kind=p_kind and resolved_at is null
$$;

-- Daily limit 2: the org's third task is not claimed while another org's task is.
insert into app_private.organization_quota_overrides(organization_id, daily_requests) values (pg_temp.org('a'), 2);
select pg_temp.new_run('a', 'a-three', 3) is not null as created;
select pg_temp.new_run('b', 'b-one', 1) is not null as created;
create temporary table q1 as select * from app_private.claim_measurement_tasks(10);
select is((select count(*)::integer from q1 where organization_id=pg_temp.org('a')), 2, 'org at its daily limit stops claiming at the limit');
select is((select count(*)::integer from q1 where organization_id=pg_temp.org('b')), 1, 'another org is still claimed in the same batch');
select is(app_private.organization_request_usage(pg_temp.org('a'), pg_temp.today()), 2, 'unexpired leases count toward usage');

-- Settled requests replace the lease charge; reconcile closes the over-quota queued work visibly.
select ok(bool_and(pg_temp.complete(task_id, 1)), 'org A attempts settle') from q1 where organization_id=pg_temp.org('a');
select ok(pg_temp.complete((select task_id from q1 where organization_id=pg_temp.org('b')), 1), 'org B attempt settles');
select is(app_private.organization_request_usage(pg_temp.org('a'), pg_temp.today()), 2, 'recorded requests count toward usage');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10) where organization_id=pg_temp.org('a')), 0, 'no claim at the limit');
select isnt((select terminal_tasks from app_private.reconcile_measurement_work(100)), 0, 'reconcile reports terminal tasks');
select is((select last_error from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id where r.idempotency_key='a-three' and t.status='failed'),
  'organization-quota-exhausted', 'over-quota queued task fails visibly');
select is((select status from public.measurement_runs where idempotency_key='a-three'), 'partial', 'affected run closes partial');
select is((select stalled_reason from public.measurement_runs where idempotency_key='a-three'), 'organization quota exhausted', 'run records the quota reason');
select isnt((select stalled_at from public.measurement_runs where idempotency_key='a-three'), null, 'run records when it stalled');

-- Boundary and retries: a failed attempt consumes quota; usage = limit - 1 claims exactly one.
insert into app_private.organization_quota_overrides(organization_id, daily_requests) values (pg_temp.org('b'), 3);
select pg_temp.new_run('b', 'b-retry', 1) is not null as created;
create temporary table q2 as select * from app_private.claim_measurement_tasks(10) where organization_id=pg_temp.org('b');
select ok(pg_temp.fail((select task_id from q2), 1), 'retryable failure settles');
select is((select status from public.measurement_tasks where id=(select task_id from q2)), 'queued', 'failed attempt is retried');
select is(app_private.organization_request_usage(pg_temp.org('b'), pg_temp.today()), 2, 'failed attempt requests count toward usage');
select pg_temp.new_run('b', 'b-boundary', 2) is not null as created;
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where organization_id=pg_temp.org('b') and status='queued';
create temporary table q3 as select * from app_private.claim_measurement_tasks(10) where organization_id=pg_temp.org('b');
select is((select count(*)::integer from q3), 1, 'usage at limit minus one claims exactly one task');
select is(app_private.organization_request_usage(pg_temp.org('b'), pg_temp.today()), 3, 'the claimed lease is charged');

-- Monthly limit applies independently of the daily limit.
update app_private.organization_quota_overrides set daily_requests=100, monthly_requests=3 where organization_id=pg_temp.org('b');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10) where organization_id=pg_temp.org('b')), 0, 'monthly limit stops claims');
update app_private.organization_quota_overrides set daily_requests=5, monthly_requests=null where organization_id=pg_temp.org('b');
select ok(pg_temp.complete((select task_id from q3), 2), 'boundary task settles with two requests');
select is(app_private.organization_request_usage(pg_temp.org('b'), pg_temp.today()), 4, 'org B used 4 of 5');

-- Quota alerts: warning at 80%, blocked at 100%, deduplicated.
select ok(app_private.evaluate_operational_alerts() > 0, 'evaluation reports open alerts');
select is((select count(*)::integer from app_private.operational_alerts where kind='quota-warning' and organization_id=pg_temp.org('b') and resolved_at is null), 1, 'warning at 80%');
select is((select count(*)::integer from app_private.operational_alerts where kind='quota-blocked' and organization_id=pg_temp.org('b')), 0, 'no block below the limit');
select is((select count(*)::integer from app_private.operational_alerts where kind='quota-blocked' and organization_id=pg_temp.org('a') and resolved_at is null), 1, 'blocked at 100%');
select is((select (detail->'daily'->>'used')::integer from app_private.operational_alerts where kind='quota-blocked' and organization_id=pg_temp.org('a')), 2, 'alert detail carries usage');
select is((select count(*)::integer from app_private.operational_alerts where kind='run-stalled' and organization_id=pg_temp.org('a') and resolved_at is null), 1, 'stalled run raises an alert');
select ok((select detail->'runIds' ? (select id::text from public.measurement_runs where idempotency_key='a-three') from app_private.operational_alerts where kind='run-stalled' and organization_id=pg_temp.org('a')), 'stalled alert names the run');
select ok(app_private.evaluate_operational_alerts() > 0, 'second evaluation succeeds');
select is((select count(*)::integer from app_private.operational_alerts where kind='quota-blocked' and organization_id=pg_temp.org('a')), 1, 'repeat condition keeps one row');
select is((select occurrences from app_private.operational_alerts where kind='quota-blocked' and organization_id=pg_temp.org('a')), 2, 'repeat condition increments occurrences');

-- Connector failing: three consecutive failed attempts raise; a later completion resolves.
update app_private.organization_quota_overrides set daily_requests=100 where organization_id=pg_temp.org('a');
select pg_temp.new_run('a', 'fw-fail', 1, 'fake-web') is not null as created;
create function pg_temp.claim_and_fail(p_key text) returns boolean language plpgsql as $$
declare v_task uuid;
begin
  update public.measurement_tasks t set available_at=clock_timestamp()-interval '1 second' from public.measurement_runs r where r.id=t.run_id and r.idempotency_key=p_key and t.status='queued';
  select c.task_id into strict v_task from app_private.claim_measurement_tasks(10) c join public.measurement_runs r on r.id=c.run_id where r.idempotency_key=p_key;
  return pg_temp.fail(v_task, 1);
end $$;
select ok(pg_temp.claim_and_fail('fw-fail'), 'first failure');
select ok(pg_temp.claim_and_fail('fw-fail'), 'second failure');
select app_private.evaluate_operational_alerts();
select is(pg_temp.open_alerts('connector-failing'), 0, 'two failures do not raise');
select ok(pg_temp.claim_and_fail('fw-fail'), 'third failure');
select app_private.evaluate_operational_alerts();
select is((select count(*)::integer from app_private.operational_alerts where kind='connector-failing' and connector_id='fake-web' and organization_id is null and resolved_at is null), 1, 'three consecutive failures raise connector-failing');
select is((select count(*)::integer from app_private.operational_alerts where kind='connector-failing' and connector_id='fake'), 0, 'healthy connector is not flagged');
select pg_temp.new_run('a', 'fw-ok', 1, 'fake-web') is not null as created;
select ok(pg_temp.complete((select c.task_id from app_private.claim_measurement_tasks(10) c join public.measurement_runs r on r.id=c.run_id where r.idempotency_key='fw-ok'), 1), 'later attempt completes');
select app_private.evaluate_operational_alerts();
select is(pg_temp.open_alerts('connector-failing'), 0, 'completion resolves connector-failing');
select isnt((select resolved_at from app_private.operational_alerts where kind='connector-failing' and connector_id='fake-web'), null, 'resolved alert keeps its history');

-- Evaluation follows recent activity: an org with only old usage and no queued work is neither evaluated nor alerted,
-- and attempts older than 24 hours do not flag a connector.
insert into public.organizations(id, clerk_organization_id, name) values ('77777777-7777-4777-8777-777777777777','clerk-c','Tenant C');
insert into app_private.memberships(organization_id, clerk_user_id, role) values ('77777777-7777-4777-8777-777777777777','user-c','owner');
insert into public.brands(id, organization_id, name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','77777777-7777-4777-8777-777777777777','C');
insert into public.studies(id, organization_id, brand_id, name) values
 ('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','cccccccc-cccc-4ccc-8ccc-cccccccccccc','C');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('99999999-9999-4999-8999-999999999999','77777777-7777-4777-8777-777777777777','88888888-8888-4888-8888-888888888888','1','1','{}');
select pg_temp.new_run('c', 'c-old', 1, 'old-conn') is not null as created;
select ok(pg_temp.claim_and_fail('c-old'), 'org C first old failure');
select ok(pg_temp.claim_and_fail('c-old'), 'org C second old failure');
select ok(pg_temp.claim_and_fail('c-old'), 'org C third old failure exhausts the task');
update public.measurement_task_attempts a set recorded_at=clock_timestamp()-interval '40 days'
  from public.measurement_tasks t where t.id=a.task_id and t.organization_id=pg_temp.org('c');
insert into app_private.organization_quota_overrides(organization_id, daily_requests, monthly_requests) values (pg_temp.org('c'), 1, 1);
select is((select count(*)::integer from public.measurement_tasks where organization_id=pg_temp.org('c') and status in ('queued','leased')), 0,
  'org C has no queued or leased work');
select is((select count(*)::integer from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
  where t.organization_id=pg_temp.org('c') and a.recorded_at>=clock_timestamp()-interval '31 days'), 0, 'org C usage is all older than a month');
set local track_functions = 'all';
create temporary table quota_calls as
  select coalesce(pg_stat_get_xact_function_calls('app_private.organization_quota_state(uuid)'::regprocedure), 0) as before_calls;
select app_private.evaluate_operational_alerts();
select is((select count(*)::integer from app_private.operational_alerts where organization_id=pg_temp.org('c') and kind like 'quota-%'), 0,
  'an org with only old usage and no queued work produces no quota alert');
select is(coalesce(pg_stat_get_xact_function_calls('app_private.organization_quota_state(uuid)'::regprocedure), 0) - (select before_calls from quota_calls),
  (select count(distinct organization_id)::bigint from (
    select t.organization_id from public.measurement_task_attempts a join public.measurement_tasks t on t.id=a.task_id
    where a.recorded_at>=date_trunc('month', clock_timestamp() at time zone 'UTC') at time zone 'UTC'
    union select t.organization_id from public.measurement_tasks t where t.status in ('queued','leased')) active),
  'quota state is computed only for organizations with current-month attempts or queued/leased work');
select is((select count(*)::integer from app_private.operational_alerts where kind='connector-failing' and connector_id='old-conn'), 0,
  'failures older than 24 hours do not flag a connector');

-- The server role reaches evaluation only through the public wrapper.
set local role service_role;
select ok(public.evaluate_operational_alerts() >= 0, 'service role executes the public wrapper');
reset role;

select * from finish();
rollback;
