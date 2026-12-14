begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();
set constraints all immediate;

-- Shape and privileges.
select has_table('public', 'report_snapshots', 'report snapshots are durable');
select has_table('public', 'study_report_pointers', 'each study has a latest-report pointer');
select has_function('app_private', 'publish_report_snapshot', array['uuid','text','text','jsonb'], 'publication is one database command');
select ok(has_function_privilege('service_role', 'public.publish_report_snapshot(uuid,text,text,jsonb)', 'EXECUTE'), 'server role publishes through the public RPC');
select ok(not has_function_privilege('authenticated', 'public.publish_report_snapshot(uuid,text,text,jsonb)', 'EXECUTE'), 'browser role cannot publish');
select ok(not has_function_privilege('anon', 'public.publish_report_snapshot(uuid,text,text,jsonb)', 'EXECUTE'), 'anonymous role cannot publish');
select ok(not has_function_privilege('authenticated', 'app_private.publish_report_snapshot(uuid,text,text,jsonb)', 'EXECUTE'), 'browser role cannot reach private publication');
select ok(not has_table_privilege('service_role', 'public.report_snapshots', 'INSERT'), 'server role cannot write snapshots directly');
select ok(not has_table_privilege('service_role', 'public.study_report_pointers', 'UPDATE'), 'server role cannot move the pointer directly');
select ok(not has_table_privilege('authenticated', 'public.report_snapshots', 'INSERT'), 'browser role cannot write snapshots');
select ok(has_table_privilege('authenticated', 'public.report_snapshots', 'SELECT'), 'browser role reads snapshots through RLS');
select ok(has_table_privilege('authenticated', 'public.study_report_pointers', 'SELECT'), 'browser role reads pointers through RLS');
select has_table('public', 'study_report_baselines', 'comparable baselines are durable');
select ok(has_table_privilege('authenticated', 'public.study_report_baselines', 'SELECT'), 'browser role reads baselines through RLS');
select ok(not has_table_privilege('authenticated', 'public.study_report_baselines', 'INSERT'), 'browser role cannot write baselines');
select ok(not has_table_privilege('service_role', 'public.study_report_baselines', 'UPDATE'), 'server role cannot move a baseline directly');
select ok(not has_table_privilege('service_role', 'app_private.report_snapshot_failures', 'INSERT'), 'server role cannot write failures directly');
select ok(not has_table_privilege('authenticated', 'app_private.report_snapshot_failures', 'SELECT'), 'browser role cannot read failures');
select ok(has_function_privilege('service_role', 'public.record_snapshot_failure(uuid,text)', 'EXECUTE'), 'server role records failures through the public RPC');
select ok(not has_function_privilege('authenticated', 'public.record_snapshot_failure(uuid,text)', 'EXECUTE'), 'browser role cannot record failures');
select ok(not has_function_privilege('anon', 'public.record_snapshot_failure(uuid,text)', 'EXECUTE'), 'anonymous role cannot record failures');

insert into public.organizations(id, clerk_organization_id, name) values
 ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A'),('22222222-2222-4222-8222-222222222222','clerk-b','Tenant B');
insert into app_private.memberships(organization_id, clerk_user_id, role) values
 ('11111111-1111-4111-8111-111111111111','user-a','owner'),('22222222-2222-4222-8222-222222222222','user-b','owner');
insert into public.brands(id, organization_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A');
insert into public.studies(id, organization_id, brand_id, name) values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{}');
update app_private.worker_limits set global_concurrency=8, provider_concurrency=8, tenant_concurrency=8, run_concurrency=8, lease_seconds=60, max_attempts=3 where singleton;

create function pg_temp.new_run(p_key text, p_tasks integer) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select run_id into v_id from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555',p_key,
    jsonb_build_object('runId',p_key,'organizationId','11111111-1111-4111-8111-111111111111','studyVersionId','55555555-5555-4555-8555-555555555555',
      'market','US','language','en','targets',jsonb_build_array(jsonb_build_object('key','t','connectorId','fake','connectorVersion','1')),
      'tasks',(select jsonb_agg(jsonb_build_object('key','k'||i,'targetKey','t','questionId','q'||i,'questionText','Q'||i,'repetition',1)) from generate_series(1,p_tasks) i)),
    '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
  return v_id;
end $$;
create function pg_temp.complete_claimed() returns integer language sql as $$
  select count(*)::integer from (
    select app_private.settle_measurement_attempt(c.task_id,c.lease_token,c.attempts,'completed',null,null,'{}','{"requests":1}','{"answerText":"ok"}')
    from app_private.claim_measurement_tasks(10) c) settled
$$;
create function pg_temp.run(p_key text) returns uuid language sql as $$
  select id from public.measurement_runs where idempotency_key=p_key
$$;
create function pg_temp.payload(p_run uuid, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('runId',p_run::text,'scoringVersion','scoring-v1','label','API-backed estimate',
    'targets',jsonb_build_array(jsonb_build_object('targetKey','t','status','published','planned',1))) || p_extra
$$;
create function pg_temp.key(p text) returns text language sql as $$ select encode(extensions.digest(p,'sha256'),'hex') $$;

select pg_temp.new_run('older', 1) is not null as created;
select is(pg_temp.complete_claimed(), 1, 'older run settled');
select pg_temp.new_run('newer', 1) is not null as created;
select is(pg_temp.complete_claimed(), 1, 'newer run settled');
select pg_temp.new_run('other-key', 1) is not null as created;
select pg_temp.new_run('gapped', 1) is not null as created;
select is(pg_temp.complete_claimed(), 2, 'other-key and gapped runs settled');
select pg_temp.new_run('open', 2) is not null as created;
create temporary table open_claim as select * from app_private.claim_measurement_tasks(10);
select ok((select status from public.measurement_runs where id=pg_temp.run('open')) not in ('completed','partial'), 'open run is not finished');
-- One transaction gives every run the same created_at; age the older run so recency is observable.
update public.measurement_runs set created_at=created_at-interval '1 hour' where id=pg_temp.run('older');
select is((select status from public.measurement_runs where id=pg_temp.run('newer')), 'completed', 'newer run is completed');

set local role service_role;
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,%L)$$, pg_temp.run('open'), pg_temp.key('k'), pg_temp.payload(pg_temp.run('open'))),
  '55000', null, 'a running run cannot be published');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1','not-a-key',%L)$$, pg_temp.run('newer'), pg_temp.payload(pg_temp.run('newer'))),
  '22023', null, 'a malformed comparability key is rejected');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,%L)$$, pg_temp.run('newer'), pg_temp.key('k'), pg_temp.payload(pg_temp.run('older'))),
  '22023', null, 'a payload for another run is rejected');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,'[]')$$, pg_temp.run('newer'), pg_temp.key('k')),
  '22023', null, 'a non-object payload is rejected');

create temporary table published as
  select public.publish_report_snapshot(pg_temp.run('newer'),'scoring-v1',pg_temp.key('k'),pg_temp.payload(pg_temp.run('newer'))) as id;
reset role;
select isnt((select id from published), null, 'a completed run publishes a snapshot');
select is((select latest_snapshot_id from public.study_report_pointers where study_id='33333333-3333-4333-8333-333333333333'), (select id from published), 'pointer moves to the snapshot');
select is((select study_version_id::text from public.report_snapshots where id=(select id from published)), '55555555-5555-4555-8555-555555555555', 'snapshot records its study version');

set local role service_role;
select is(public.publish_report_snapshot(pg_temp.run('newer'),'scoring-v1',pg_temp.key('k'),pg_temp.payload(pg_temp.run('newer'))), (select id from published), 'identical replay returns the same snapshot');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,%L)$$, pg_temp.run('newer'), pg_temp.key('k'), pg_temp.payload(pg_temp.run('newer'), '{"brand":"x"}')),
  '23505', null, 'a contradictory replay is rejected loudly');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,%L)$$, pg_temp.run('newer'), pg_temp.key('other'), pg_temp.payload(pg_temp.run('newer'))),
  '23505', null, 'a replay with a different comparability key is rejected');
create temporary table older_published as
  select public.publish_report_snapshot(pg_temp.run('older'),'scoring-v1',pg_temp.key('k'),pg_temp.payload(pg_temp.run('older'))) as id;
reset role;
select is((select count(*)::integer from public.report_snapshots), 2, 'one snapshot per published run');
select is((select latest_snapshot_id from public.study_report_pointers where study_id='33333333-3333-4333-8333-333333333333'), (select id from published),
  'a late snapshot of an older run does not move the pointer backwards');

-- A partial run publishes and, being newer, moves the pointer forward.
select is((select app_private.settle_measurement_attempt(c.task_id,c.lease_token,c.attempts,'completed',null,null,'{}','{"requests":1}','{"answerText":"ok"}')
  from open_claim c order by c.task_id limit 1), true, 'one open task completes');
select is((select app_private.settle_measurement_attempt(c.task_id,c.lease_token,c.attempts,'failed','authentication',null,'{}','{"requests":1}',null)
  from open_claim c order by c.task_id desc limit 1), true, 'the other open task fails permanently');
select is((select status from public.measurement_runs where id=pg_temp.run('open')), 'partial', 'open run is partial');
update public.measurement_runs set created_at=created_at+interval '1 hour' where id=pg_temp.run('open');
create temporary table partial_published as
  select app_private.publish_report_snapshot(pg_temp.run('open'),'scoring-v1',pg_temp.key('k'),pg_temp.payload(pg_temp.run('open'))) as id;
select is((select latest_snapshot_id from public.study_report_pointers where study_id='33333333-3333-4333-8333-333333333333'), (select id from partial_published),
  'a partial run of a newer run moves the pointer forward');

-- Baselines: only completed runs whose every planned target published; one row per comparability key.
create function pg_temp.baseline(p_key text) returns uuid language sql as $$
  select snapshot_id from public.study_report_baselines where study_id='33333333-3333-4333-8333-333333333333' and comparability_key=pg_temp.key(p_key)
$$;
select is(pg_temp.baseline('k'), (select id from published), 'a completed, fully published run sets the baseline');
select isnt(pg_temp.baseline('k'), (select id from partial_published), 'a newer partial run moves latest but not the baseline');
create temporary table other_published as
  select app_private.publish_report_snapshot(pg_temp.run('other-key'),'scoring-v1',pg_temp.key('k2'),pg_temp.payload(pg_temp.run('other-key'))) as id;
select is(pg_temp.baseline('k2'), (select id from other_published), 'a different comparability key creates a separate baseline');
select is(pg_temp.baseline('k'), (select id from published), 'the original baseline is untouched by another key');
select isnt(app_private.publish_report_snapshot(pg_temp.run('gapped'),'scoring-v1',pg_temp.key('k3'),pg_temp.payload(pg_temp.run('gapped'),
  '{"targets":[{"targetKey":"t","status":"published","planned":1},{"targetKey":"u","status":"insufficient-coverage","planned":2},{"targetKey":"g","status":"unavailable","planned":0}]}')), null,
  'a completed run with an under-covered target still publishes');
select is(pg_temp.baseline('k3'), null, 'a completed run with an unpublished planned target sets no baseline');
select is((select count(*)::integer from public.study_report_baselines), 2, 'two baselines exist');

-- Durable snapshot failures.
select is(app_private.record_snapshot_failure(pg_temp.run('gapped'), 'build-error'), true, 'a failure is recorded');
select is(app_private.record_snapshot_failure(pg_temp.run('gapped'), '23505'), true, 'recording again is idempotent');
select is((select reason from app_private.report_snapshot_failures where run_id=pg_temp.run('gapped')), 'build-error', 'the first reason is kept');
select throws_ok(format($$select app_private.record_snapshot_failure(%L,'Acme said hello')$$, pg_temp.run('gapped')), '22023', null, 'free text is not a reason');
select throws_ok($$select app_private.record_snapshot_failure('99999999-9999-4999-8999-999999999999','build-error')$$, 'P0002', null, 'unknown runs are rejected');

-- Immutability.
select throws_ok($$update public.report_snapshots set payload='{}'$$, '55000', null, 'snapshots cannot be updated');
select throws_ok($$delete from public.report_snapshots$$, '55000', null, 'snapshots cannot be deleted');

-- Tenant isolation.
select set_config('test.newer_snapshot', (select id::text from published), true) is not null as remembered;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"clerk-a"}', true);
select is((select count(*)::integer from public.report_snapshots), 5, 'tenant A reads its snapshots');
select is((select count(*)::integer from public.study_report_pointers), 1, 'tenant A reads its pointer');
select is((select count(*)::integer from public.study_report_baselines), 2, 'tenant A reads its baselines');
select set_config('request.jwt.claims', '{"sub":"user-b","org_id":"clerk-b"}', true);
select is((select count(*)::integer from public.report_snapshots where id=current_setting('test.newer_snapshot')::uuid), 0, 'tenant B cannot read tenant A snapshot by id');
select is((select count(*)::integer from public.study_report_pointers), 0, 'tenant B cannot read tenant A pointer');
select is((select count(*)::integer from public.study_report_baselines), 0, 'tenant B cannot read tenant A baselines');
select throws_ok(format($$select public.publish_report_snapshot(%L,'scoring-v1',%L,%L)$$, pg_temp.run('older'), pg_temp.key('k'), pg_temp.payload(pg_temp.run('older'))),
  '42501', null, 'authenticated cannot execute publish');
reset role;

select * from finish();
rollback;
