begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();

-- Shape and privileges.
select has_table('app_private', 'provider_prices', 'prices are durable');
select has_table('app_private', 'billed_provider_costs', 'billed totals are durable');
select ok(not has_table_privilege('service_role', 'app_private.provider_prices', 'INSERT'), 'server role cannot change prices');
select ok(not has_table_privilege('authenticated', 'app_private.billed_provider_costs', 'SELECT'), 'browser role cannot read billed costs');
select ok(not has_table_privilege('service_role', 'app_private.billed_provider_costs', 'INSERT'), 'server role records billed costs only through the RPC');
select ok(has_function_privilege('service_role', 'public.record_billed_provider_cost(text,date,numeric,text)', 'EXECUTE'), 'server role records billed costs');
select ok(has_function_privilege('service_role', 'public.reconcile_provider_costs(date,date)', 'EXECUTE'), 'server role reconciles');
select ok(not has_function_privilege('authenticated', 'public.reconcile_provider_costs(date,date)', 'EXECUTE'), 'browser role cannot reconcile');
select ok(not has_function_privilege('anon', 'public.record_billed_provider_cost(text,date,numeric,text)', 'EXECUTE'), 'anonymous role cannot record billed costs');
select ok(not has_function_privilege('service_role', 'app_private.attempt_cost_usd(text,text,timestamptz,jsonb)', 'EXECUTE'), 'private cost helper is not exposed');

-- Seeded prices.
select is((select count(*)::integer from app_private.provider_prices), 6, 'six seeded price rows');
select is(app_private.attempt_cost_usd('anthropic-web-search','claude-sonnet-5-5','2026-11-16 12:00Z',
  '{"requests":1,"inputTokens":15000,"outputTokens":1000,"searchCalls":1}'), 0.05::numeric, 'claude-sonnet-5-5: a typical pilot answer costs about 5 cents');
select throws_ok($$insert into app_private.provider_prices values ('x','m','2026-11-01',null,-1,0,0,'https://example.com')$$, '23514', null, 'prices are non-negative');
select throws_ok($$insert into app_private.provider_prices values ('x','m','2026-11-01',null,1,1,1,'http://example.com')$$, '23514', null, 'price source must be https');
select throws_ok($$insert into app_private.provider_prices values ('openai-web-search','gpt-4.1-mini','2026-11-01',null,1,1,1,'https://example.com')$$, '23505', null, 'one price per connector, model, date and tier');

-- Price lookup: per-token rates, per-call search, prompt tiers, effective dates, missing prices.
select is(app_private.attempt_cost_usd('openai-web-search','gpt-4.1-mini','2026-11-01 12:00Z',
  '{"requests":1,"inputTokens":1000000,"outputTokens":1000000,"searchCalls":2}'), 2.02::numeric, 'gpt-4.1-mini: $0.40 in + $1.60 out per MTok + $0.01 per search');
select is(app_private.attempt_cost_usd('anthropic-web-search','claude-haiku-5-5','2026-11-01 12:00Z',
  '{"requests":1,"inputTokens":100000,"outputTokens":1000000,"searchCalls":1}'), 0.52::numeric, 'Haiku 5.5 at the 100k boundary uses the short-prompt tier');
select is(app_private.attempt_cost_usd('anthropic-web-search','claude-haiku-5-5','2026-11-01 12:00Z',
  '{"requests":1,"inputTokens":100001,"outputTokens":0,"searchCalls":0}'), 0.0500005::numeric, 'Haiku 5.5 over 100k uses the long-prompt tier');
select is(app_private.attempt_cost_usd('openai-web-search','gpt-4.1-mini','2026-10-31 23:59Z','{"inputTokens":10}'), null, 'no price before its effective date');
select is(app_private.attempt_cost_usd('openai-web-search','gpt-5','2026-11-01 12:00Z','{"inputTokens":10}'), null, 'unknown model has no price');
select is(app_private.attempt_cost_usd('openai-web-search','gpt-4.1-mini','2026-11-01 12:00Z','{"inputTokens":-5,"outputTokens":"9","searchCalls":1}'),
  0.01::numeric, 'malformed or negative usage counts as zero');
insert into app_private.provider_prices values ('openai-web-search','gpt-4.1-mini','2026-11-05',null,1,1,0,'https://example.com/new');
select is(app_private.attempt_cost_usd('openai-web-search','gpt-4.1-mini','2026-11-04 23:00Z','{"inputTokens":1000000}'), 0.40::numeric, 'older price applies before a change');
select is(app_private.attempt_cost_usd('openai-web-search','gpt-4.1-mini','2026-11-05 00:00Z','{"inputTokens":1000000}'), 1::numeric, 'newer price applies from its date');
delete from app_private.provider_prices where effective_from='2026-11-05';

-- Fixture: one run per provider; attempts inserted with explicit times and usage.
insert into public.organizations(id, clerk_organization_id, name) values ('11111111-1111-4111-8111-111111111111','clerk-a','Tenant A');
insert into app_private.memberships(organization_id, clerk_user_id, role) values ('11111111-1111-4111-8111-111111111111','user-a','owner');
insert into public.brands(id, organization_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A');
insert into public.studies(id, organization_id, brand_id, name) values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
insert into public.study_versions(id, organization_id, study_id, panel_version, method_version, definition) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{}');

create function pg_temp.new_run(p_key text, p_connector text, p_tasks integer) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select run_id into v_id from public.create_measurement_run('11111111-1111-4111-8111-111111111111','user-a',
    '55555555-5555-4555-8555-555555555555',p_key,
    jsonb_build_object('runId',p_key,'organizationId','11111111-1111-4111-8111-111111111111','studyVersionId','55555555-5555-4555-8555-555555555555',
      'market','US','language','en','targets',jsonb_build_array(jsonb_build_object('key','t','connectorId',p_connector,'connectorVersion','1')),
      'tasks',(select jsonb_agg(jsonb_build_object('key','k'||i,'targetKey','t','questionId','q'||i,'questionText','Q'||i,'repetition',1)) from generate_series(1,p_tasks) i)),
    '{"version":"measurement-limits-v1","maxTasks":5,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
  return v_id;
end $$;
create function pg_temp.task(p_connector text, p_question text) returns uuid language sql as $$
  select t.id from public.measurement_tasks t where t.provider_key=p_connector and t.question_id=p_question
$$;
create function pg_temp.attempt(p_task uuid, p_attempt integer, p_outcome text, p_at timestamptz, p_model text, p_usage jsonb, p_provenance boolean default true)
returns void language sql as $$
  insert into public.measurement_task_attempts(task_id, attempt, lease_token, outcome, error_code, provenance, usage, recorded_at)
  values (p_task, p_attempt, gen_random_uuid(), p_outcome, case when p_outcome='failed' then 'provider-error' end,
    case when p_provenance then jsonb_build_object('connectorId',(select provider_key from public.measurement_tasks where id=p_task),'model',p_model) else '{}'::jsonb end,
    p_usage, p_at)
$$;
select pg_temp.new_run('cost-openai','openai-web-search',4);
select pg_temp.new_run('cost-anthropic','anthropic-web-search',2);

-- Day 1 OpenAI: completed ($0.40 + $0.01), a failed first try and its retry ($0.01 each), a zero-request attempt (free): $0.43.
select pg_temp.attempt(pg_temp.task('openai-web-search','q1'),1,'completed','2026-11-01 10:00Z','gpt-4.1-mini','{"requests":1,"inputTokens":1000000,"outputTokens":0,"searchCalls":1}');
select pg_temp.attempt(pg_temp.task('openai-web-search','q2'),1,'failed','2026-11-01 10:00Z','gpt-4.1-mini','{"requests":1,"inputTokens":0,"outputTokens":0,"searchCalls":1}');
select pg_temp.attempt(pg_temp.task('openai-web-search','q2'),2,'completed','2026-11-01 10:05Z','gpt-4.1-mini','{"requests":1,"inputTokens":0,"outputTokens":0,"searchCalls":1}');
select pg_temp.attempt(pg_temp.task('openai-web-search','q3'),1,'failed','2026-11-01 10:00Z','gpt-4.1-mini','{"requests":0}');
-- Day 1 OpenAI, unpriced model; provenance missing falls back to the task's provider key.
select pg_temp.attempt(pg_temp.task('openai-web-search','q4'),1,'completed','2026-11-01 11:00Z','gpt-9','{"requests":1,"inputTokens":10}');
-- Day 1 Anthropic: priced; day 2 Anthropic: priced.
select pg_temp.attempt(pg_temp.task('anthropic-web-search','q1'),1,'completed','2026-11-01 23:59:59Z','claude-haiku-5-5','{"requests":1,"inputTokens":0,"outputTokens":2000000,"searchCalls":0}');
select pg_temp.attempt(pg_temp.task('anthropic-web-search','q2'),1,'completed','2026-11-02 00:00:00Z','claude-haiku-5-5','{"requests":1,"inputTokens":0,"outputTokens":0,"searchCalls":3}', false);

select results_eq(
  $$select connector_id, day, estimated_usd, attempts, unpriced_attempts, unpriced_models
    from app_private.estimated_provider_costs('2026-11-01','2026-11-02') order by 1,2$$,
  $$values ('anthropic-web-search'::text,'2026-11-01'::date,1.00::numeric,1,0,'[]'::jsonb),
           ('anthropic-web-search','2026-11-02',0,1,1,'["unknown"]'::jsonb),
           ('openai-web-search','2026-11-01',0.43,4,1,'["gpt-9"]'::jsonb)$$,
  'estimates group by UTC day, count failed and retried attempts, skip zero-request attempts, and report unpriced models');
select is((select count(*)::integer from app_private.estimated_provider_costs('2026-11-02','2026-11-02') where connector_id='openai-web-search'), 0,
  'window bounds exclude other days');

-- Billed totals.
select lives_ok($$select public.record_billed_provider_cost('openai-web-search','2026-11-01',0.40,'openai-costs-api')$$, 'records a billed day');
select lives_ok($$select public.record_billed_provider_cost('openai-web-search','2026-11-01',0.43,'openai-costs-api')$$, 're-fetch replaces the billed day');
select is((select billed_usd from app_private.billed_provider_costs where connector_id='openai-web-search' and day='2026-11-01'), 0.43::numeric, 'latest fetch wins');
select throws_ok($$select public.record_billed_provider_cost('openai-web-search','2026-11-01',-1,'openai-costs-api')$$, '23514', null, 'billed cost is non-negative');
select throws_ok($$select public.record_billed_provider_cost('openai-web-search','2026-11-01',1,'anthropic-cost-report')$$, '23514', null, 'source must match the connector');
select throws_ok($$select public.record_billed_provider_cost('fake-web','2026-11-01',1,'openai-costs-api')$$, '23514', null, 'only provider connectors are billed');
select throws_ok($$select public.record_billed_provider_cost('openai-web-search',(current_date+2),1,'openai-costs-api')$$, '22023', null, 'future days are refused');

-- Reconciliation window validation.
select throws_ok($$select * from public.reconcile_provider_costs('2026-11-02','2026-11-01')$$, '22023', null, 'window end before start is refused');
select throws_ok($$select * from public.reconcile_provider_costs('2026-10-01','2026-11-01')$$, '22023', null, 'window over 31 days is refused');
select lives_ok($$select * from public.reconcile_provider_costs('2026-10-02','2026-11-01')$$, '31-day window is accepted');

-- Price-missing alerts for both connectors with unpriced attempts; no drift while billed matches or is under $1.
select * from public.reconcile_provider_costs('2026-11-01','2026-11-02');
select is((select count(*)::integer from app_private.operational_alerts where kind='price-missing' and resolved_at is null), 2, 'one price-missing alert per affected connector');
select is((select detail->'models' from app_private.operational_alerts where kind='price-missing' and connector_id='openai-web-search' and resolved_at is null),
  '["gpt-9"]'::jsonb, 'price-missing names the unpriced model');
select is((select count(*)::integer from app_private.operational_alerts where kind='cost-drift'), 0, 'matching or sub-dollar billing raises no drift');

-- Drift above 10% on a day billed at least $1 raises an alert; exactly 10% does not.
select public.record_billed_provider_cost('anthropic-web-search','2026-11-01',1.10,'anthropic-cost-report');
select * from public.reconcile_provider_costs('2026-11-01','2026-11-02');
select is((select count(*)::integer from app_private.operational_alerts where kind='cost-drift' and resolved_at is null), 0, 'drift of exactly 10% is tolerated');
select public.record_billed_provider_cost('anthropic-web-search','2026-11-01',1.20,'anthropic-cost-report');
select public.record_billed_provider_cost('openai-web-search','2026-11-01',0.90,'openai-costs-api');
select results_eq($$select connector_id, day, estimated_usd, billed_usd, drift_ratio from public.reconcile_provider_costs('2026-11-01','2026-11-02')$$,
  $$values ('anthropic-web-search'::text,'2026-11-01'::text,1.00::numeric,1.20::numeric,0.1667::numeric),
           ('anthropic-web-search','2026-11-02',0,null,null),
           ('openai-web-search','2026-11-01',0.43,0.90,0.5222)$$,
  'reconciliation compares estimated and billed per connector and day');
select is((select count(*)::integer from app_private.operational_alerts where kind='cost-drift' and resolved_at is null), 1, 'drift alert only where billed is at least $1');
select is((select detail->'days'->0->>'driftRatio' from app_private.operational_alerts where kind='cost-drift' and resolved_at is null), '0.1667', 'drift detail records the ratio');
select public.reconcile_provider_costs('2026-11-01','2026-11-02');
select is((select occurrences from app_private.operational_alerts where kind='cost-drift' and resolved_at is null), 2, 'repeat sighting deduplicates');
select public.record_billed_provider_cost('anthropic-web-search','2026-11-01',1.00,'anthropic-cost-report');
select * from public.reconcile_provider_costs('2026-11-01','2026-11-02');
select is((select count(*)::integer from app_private.operational_alerts where kind='cost-drift' and resolved_at is null), 0, 'drift alert resolves when billing matches');

-- Pricing the missing model resolves its alert; the connector without provenance stays unpriced.
insert into app_private.provider_prices values ('openai-web-search','gpt-9','2026-11-01',null,1,1,0,'https://example.com/gpt-9');
select * from public.reconcile_provider_costs('2026-11-01','2026-11-02');
select is((select count(*)::integer from app_private.operational_alerts where kind='price-missing' and connector_id='openai-web-search' and resolved_at is null), 0,
  'adding the price resolves the alert');
select is((select count(*)::integer from app_private.operational_alerts where kind='price-missing' and connector_id='anthropic-web-search' and resolved_at is null), 1,
  'an attempt without a model stays unpriced');

-- Existing alert kinds are unaffected; unknown kinds are still refused.
select throws_ok($$insert into app_private.operational_alerts(kind) values ('unknown-kind')$$, '23514', null, 'alert kinds stay closed');

select * from finish();
rollback;
