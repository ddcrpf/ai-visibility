begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();
-- Check the completed-has-evidence invariant at every statement rather than only at commit.
set constraints all immediate;

select has_table('public', 'measurement_task_attempts', 'attempt usage and provenance are durable');
select has_table('public', 'measurement_observations', 'one selected observation is durable per task');
select has_function('app_private', 'settle_measurement_attempt', array['uuid','uuid','integer','text','text','integer','jsonb','jsonb','jsonb'], 'settlement is one fenced command');
select hasnt_function('app_private', 'record_measurement_attempt', 'the unlocked evidence writer is gone');
select ok(has_function_privilege('service_role', 'public.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb)', 'EXECUTE'), 'server role settles through the public RPC');
select ok(not has_function_privilege('authenticated', 'public.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb)', 'EXECUTE'), 'browser role cannot settle work');
select ok(not has_function_privilege('anon', 'app_private.settle_measurement_attempt(uuid,uuid,integer,text,text,integer,jsonb,jsonb,jsonb)', 'EXECUTE'), 'anonymous role cannot reach private settlement');
select ok(not has_function_privilege('service_role', 'public.finish_measurement_task(uuid,uuid,jsonb)', 'EXECUTE'), 'server role cannot complete without evidence');
select ok(not has_function_privilege('service_role', 'public.fail_measurement_task(uuid,uuid,text,integer)', 'EXECUTE'), 'server role cannot fail without recording the attempt');
select ok(not has_function_privilege('service_role', 'app_private.finish_measurement_task(uuid,uuid,jsonb)', 'EXECUTE'), 'server role cannot bypass through the private completion');
select ok(not has_table_privilege('service_role', 'public.measurement_task_attempts', 'INSERT'), 'server role cannot write attempts directly');
select ok(not has_table_privilege('service_role', 'public.measurement_observations', 'INSERT'), 'server role cannot write observations directly');
select ok(not has_table_privilege('authenticated', 'public.measurement_task_attempts', 'SELECT'), 'browser role cannot read raw attempt usage');
select ok(not has_table_privilege('authenticated', 'public.measurement_observations', 'SELECT'), 'browser role cannot read raw observations');

insert into public.organizations(id, clerk_organization_id, name) values ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A');
insert into app_private.memberships(organization_id, clerk_user_id, role) values ('11111111-1111-4111-8111-111111111111','user-a','owner');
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

-- Atomic completion, identical replay and contradictory replay.
select pg_temp.new_run('settle-run', 1) is not null as created;
create temporary table c1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='settle-run');
select throws_ok(format($$select app_private.settle_measurement_attempt(%L,%L,%s,'completed',null,null,'{}','{}',null)$$,(select task_id from c1),(select lease_token from c1),(select attempts from c1)),
  '22023', null, 'completion without an observation is rejected');
select is(app_private.settle_measurement_attempt((select task_id from c1),(select lease_token from c1),(select attempts from c1),'completed',null,null,
  '{"connectorId":"fake"}','{"inputTokens":7,"outputTokens":3,"searchCalls":1,"requests":1}','{"answerText":"saved"}'), true, 'current fence settles completion');
select is((select status from public.measurement_tasks where id=(select task_id from c1)), 'completed', 'task is completed');
select is((select observation->>'answerText' from public.measurement_observations where task_id=(select task_id from c1)), 'saved', 'selected observation committed with the task');
select is((select usage->>'inputTokens' from public.measurement_task_attempts where task_id=(select task_id from c1)), '7', 'attempt usage committed with the task');
select is((select status from public.measurement_runs where idempotency_key='settle-run'), 'completed', 'run aggregate state updated in the same transaction');
select is(app_private.settle_measurement_attempt((select task_id from c1),(select lease_token from c1),(select attempts from c1),'completed',null,null,
  '{"connectorId":"fake"}','{"inputTokens":7,"outputTokens":3,"searchCalls":1,"requests":1}','{"answerText":"saved"}'), true, 'identical replay is acknowledged');
select throws_ok(format($$select app_private.settle_measurement_attempt(%L,%L,%s,'completed',null,null,'{}','{}','{"answerText":"different"}')$$,(select task_id from c1),(select lease_token from c1),(select attempts from c1)),
  '23505', null, 'contradictory replay is rejected loudly');
select throws_ok(format($$select app_private.settle_measurement_attempt(%L,%L,%s,'failed','timeout',null,'{}','{}',null)$$,(select task_id from c1),(select lease_token from c1),(select attempts from c1)),
  '23505', null, 'contradictory outcome replay is rejected loudly');
select is((select count(*)::integer from public.measurement_observations where task_id=(select task_id from c1)), 1, 'exactly one selected observation after replays');
select is((select count(*)::integer from public.measurement_task_attempts where task_id=(select task_id from c1)), 1, 'exactly one attempt row after replays');

-- Failed attempt usage is retained and a retry selects exactly one observation.
select pg_temp.new_run('retry-run', 1) is not null as created;
create temporary table r1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='retry-run');
select is(app_private.settle_measurement_attempt((select task_id from r1),(select lease_token from r1),1,'failed','rate-limited',0,
  '{"providerRequestId":"r1"}','{"inputTokens":11,"outputTokens":0,"searchCalls":0,"requests":1}',null), true, 'transient failure settles');
select is((select status from public.measurement_tasks where id=(select task_id from r1)), 'queued', 'transient failure is retried');
select is((select usage->>'inputTokens' from public.measurement_task_attempts where task_id=(select task_id from r1) and attempt=1), '11', 'failed-attempt usage is retained');
select is(app_private.settle_measurement_attempt((select task_id from r1),(select lease_token from r1),1,'failed','rate-limited',0,
  '{"providerRequestId":"r1"}','{"inputTokens":11,"outputTokens":0,"searchCalls":0,"requests":1}',null), true, 'failed settlement replay after requeue is acknowledged');
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where id=(select task_id from r1);
create temporary table r2 as select * from app_private.claim_measurement_tasks(10) where task_id=(select task_id from r1);
select is((select attempts from r2), 2, 'retry is a new attempt');
select is(app_private.settle_measurement_attempt((select task_id from r2),(select lease_token from r2),2,'completed',null,null,'{}','{"inputTokens":5,"outputTokens":2,"searchCalls":0,"requests":1}','{"answerText":"retry"}'), true, 'retry completes');
select is((select attempt from public.measurement_observations where task_id=(select task_id from r1)), 2, 'selected observation belongs to the successful attempt');
select is((select count(*)::integer from public.measurement_task_attempts where task_id=(select task_id from r1)), 2, 'both attempts are auditable');

-- Over-limit usage is retained and stops dispatch.
select pg_temp.new_run('budget-run', 1) is not null as created;
create temporary table b1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='budget-run');
select is(app_private.settle_measurement_attempt((select task_id from b1),(select lease_token from b1),1,'failed','budget-exhausted',null,
  '{"limits":{"maxOutputTokens":8000}}','{"inputTokens":4,"outputTokens":9001,"searchCalls":0,"requests":1}',null), true, 'budget exhaustion settles');
select is((select status from public.measurement_tasks where id=(select task_id from b1)), 'failed', 'budget exhaustion is terminal');
select is((select usage->>'outputTokens' from public.measurement_task_attempts where task_id=(select task_id from b1)), '9001', 'over-limit usage remains auditable');
select is((select count(*)::integer from app_private.claim_measurement_tasks(10) where task_id=(select task_id from b1)), 0, 'no further dispatch after budget exhaustion');

-- Stale fences: expired-but-unreconciled, reclaimed, and cancelled leases cannot publish first.
select pg_temp.new_run('stale-run', 1) is not null as created;
create temporary table s1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='stale-run');
update public.measurement_tasks set lease_expires_at=clock_timestamp()-interval '1 second' where id=(select task_id from s1);
select is(app_private.settle_measurement_attempt((select task_id from s1),(select lease_token from s1),1,'completed',null,null,'{}','{}','{"answerText":"late"}'), false, 'expired lease cannot publish even before reconciliation');
select is(app_private.settle_measurement_attempt((select task_id from s1),(select lease_token from s1),1,'failed','timeout',null,'{}','{"inputTokens":1}',null), false, 'expired lease cannot publish a failure');
select is((select recovered_tasks from app_private.reconcile_measurement_work(10)), 1, 'expired lease is recovered');
update public.measurement_tasks set available_at=clock_timestamp()-interval '1 second' where id=(select task_id from s1);
create temporary table s2 as select * from app_private.claim_measurement_tasks(10) where task_id=(select task_id from s1);
select is(app_private.settle_measurement_attempt((select task_id from s1),(select lease_token from s1),1,'completed',null,null,'{}','{}','{"answerText":"late"}'), false, 'old fence cannot publish after reclaim');
select is(app_private.settle_measurement_attempt((select task_id from s1),(select lease_token from s1),2,'completed',null,null,'{}','{}','{"answerText":"late"}'), false, 'old fence cannot borrow the new attempt number');
select is((select count(*)::integer from public.measurement_task_attempts where task_id=(select task_id from s1)), 0, 'stale publications write nothing');
select is(app_private.settle_measurement_attempt((select task_id from s2),(select lease_token from s2),2,'completed',null,null,'{}','{}','{"answerText":"current"}'), true, 'replacement fence publishes');

select pg_temp.new_run('cancel-run', 1) is not null as created;
create temporary table x1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='cancel-run');
select is(app_private.cancel_measurement_run((select run_id from x1),'11111111-1111-4111-8111-111111111111'), true, 'run cancelled with work in flight');
update public.measurement_tasks set lease_expires_at=clock_timestamp()-interval '1 second' where id=(select task_id from x1);
select is((select recovered_tasks from app_private.reconcile_measurement_work(10)), 1, 'cancelled in-flight lease is closed');
select is(app_private.settle_measurement_attempt((select task_id from x1),(select lease_token from x1),1,'completed',null,null,'{}','{}','{"answerText":"late"}'), false, 'late first publication after cancellation is rejected');
select is((select status from public.measurement_tasks where id=(select task_id from x1)), 'cancelled', 'cancelled task stays cancelled');

-- Crash injection at each settlement write: the failed transaction leaves neither side changed.
create function pg_temp.inject() returns trigger language plpgsql as $$
begin
  if current_setting('fp.inject', true) = tg_table_name then raise exception 'injected crash at %', tg_table_name using errcode='XX000'; end if;
  return coalesce(new, old);
end $$;
create trigger inject_attempt before insert on public.measurement_task_attempts for each row execute function pg_temp.inject();
create trigger inject_observation before insert on public.measurement_observations for each row execute function pg_temp.inject();
create trigger inject_task before update on public.measurement_tasks for each row execute function pg_temp.inject();
create trigger inject_run before update on public.measurement_runs for each row execute function pg_temp.inject();

select pg_temp.new_run('crash-run', 1) is not null as created;
create temporary table k1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='crash-run');
create function pg_temp.crash_leaves_no_trace(p_point text) returns setof text language plpgsql as $$
begin
  perform set_config('fp.inject', p_point, true);
  return next throws_ok(format($q$select app_private.settle_measurement_attempt(%L,%L,1,'completed',null,null,'{}','{"inputTokens":1}','{"answerText":"crash"}')$q$,
    (select task_id from k1),(select lease_token from k1)), 'XX000', null, 'crash injected at '||p_point);
  perform set_config('fp.inject', '', true);
  return next is((select count(*)::integer from public.measurement_task_attempts where task_id=(select task_id from k1)), 0, p_point||' crash leaves no attempt row');
  return next is((select count(*)::integer from public.measurement_observations where task_id=(select task_id from k1)), 0, p_point||' crash leaves no observation');
  return next is((select status from public.measurement_tasks where id=(select task_id from k1)), 'leased', p_point||' crash leaves the task leased');
  return next is((select status from public.measurement_runs where idempotency_key='crash-run'), 'queued', p_point||' crash leaves the run unchanged');
end $$;
select * from pg_temp.crash_leaves_no_trace('measurement_task_attempts');
select * from pg_temp.crash_leaves_no_trace('measurement_observations');
select * from pg_temp.crash_leaves_no_trace('measurement_tasks');
select * from pg_temp.crash_leaves_no_trace('measurement_runs');
select is(app_private.settle_measurement_attempt((select task_id from k1),(select lease_token from k1),1,'completed',null,null,'{}','{"inputTokens":1}','{"answerText":"crash"}'), true, 'retry after crashes settles');
select is((select count(*)::integer from public.measurement_observations where task_id=(select task_id from k1)), 1, 'retry after crashes yields one selected observation');

-- The database itself refuses a completed task without evidence.
select pg_temp.new_run('bare-run', 1) is not null as created;
create temporary table n1 as select * from app_private.claim_measurement_tasks(10) where run_id=(select id from public.measurement_runs where idempotency_key='bare-run');
select throws_ok(format($$select app_private.finish_measurement_task(%L,%L,'{}')$$,(select task_id from n1),(select lease_token from n1)),
  '23514', null, 'bare completion without a selected observation cannot commit');

select * from finish();
rollback;
