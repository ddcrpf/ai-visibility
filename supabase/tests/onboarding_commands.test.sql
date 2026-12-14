begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to authenticated, anon, service_role;
set local search_path = public, extensions;
select no_plan();

-- Shape and privileges.
select has_function('public', 'onboard_organization', array['text','text','text'], 'onboarding is one database command');
select has_function('public', 'create_study_version', array['uuid','text','text','text','jsonb'], 'study creation is one database command');
select ok(has_function_privilege('service_role', 'public.onboard_organization(text,text,text)', 'EXECUTE'), 'server role onboards');
select ok(not has_function_privilege('authenticated', 'public.onboard_organization(text,text,text)', 'EXECUTE'), 'browser role cannot onboard');
select ok(not has_function_privilege('anon', 'public.onboard_organization(text,text,text)', 'EXECUTE'), 'anonymous role cannot onboard');
select ok(has_function_privilege('service_role', 'public.create_study_version(uuid,text,text,text,jsonb)', 'EXECUTE'), 'server role creates study versions');
select ok(not has_function_privilege('authenticated', 'public.create_study_version(uuid,text,text,text,jsonb)', 'EXECUTE'), 'browser role cannot create study versions');
select ok(not has_function_privilege('anon', 'public.create_study_version(uuid,text,text,text,jsonb)', 'EXECUTE'), 'anonymous role cannot create study versions');
select is((select prosecdef from pg_proc where oid = 'public.onboard_organization(text,text,text)'::regprocedure), true, 'onboarding is security definer');
select is((select prosecdef from pg_proc where oid = 'public.create_study_version(uuid,text,text,text,jsonb)'::regprocedure), true, 'study creation is security definer');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.onboard_organization(text,text,text)'::regprocedure), 'onboarding pins an empty search path');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.create_study_version(uuid,text,text,text,jsonb)'::regprocedure), 'study creation pins an empty search path');

create temporary table fixture(definition jsonb) on commit drop;
grant select on fixture to service_role;
insert into fixture values (
-- shared fixture: tests/fixtures/study-definition.json
'{"brand":{"id":"brand","name":"Acme","aliases":["Acme Inc"]},"competitors":[{"id":"rival","name":"Rival","aliases":[]}],"questions":[{"id":"q1","text":"Which project tools are best?","intentId":"best-tools","kind":"discovery"},{"id":"q2","text":"Is Acme reliable?","intentId":"brand-trust","kind":"recognition"}],"market":"US","language":"en","repetitions":2,"targetKeys":["openai-web-search"]}'
);
create function pg_temp.def(p_patch jsonb default '{}') returns jsonb language sql as $$ select definition || p_patch from fixture $$;
create function pg_temp.questions(p_count integer, p_kind text default 'discovery') returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id','q'||i,'text','Question '||i,'intentId','intent','kind',p_kind)) from generate_series(1,p_count) i
$$;
create function pg_temp.competitors(p_count integer) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id','c'||i,'name','Competitor '||i,'aliases','[]'::jsonb)), '[]'::jsonb) from generate_series(1,p_count) i
$$;
create function pg_temp.org() returns uuid language sql as $$ select id from public.organizations where clerk_organization_id = 'dev_acme' $$;

-- Onboarding.
set local role service_role;
select isnt(public.onboard_organization('dev_acme', 'user-a', 'Acme'), null, 'first sign-in creates the organization');
reset role;
select is((select name from public.organizations where clerk_organization_id = 'dev_acme'), 'Acme', 'organization keeps its name');
select is((select role from app_private.memberships where organization_id = pg_temp.org() and clerk_user_id = 'user-a' and active), 'owner', 'creator becomes the active owner');
set local role service_role;
select is(public.onboard_organization('dev_acme', 'user-a', 'Acme'), pg_temp.org(), 'returning member gets the same organization');
select throws_ok($$select public.onboard_organization('dev_acme', 'user-b', 'Acme')$$, '42501', null, 'another user cannot attach to an existing organization');
select throws_ok($$select public.onboard_organization(' ', 'user-a', 'Acme')$$, '22023', null, 'blank organization id is rejected');
select throws_ok($$select public.onboard_organization('dev_blank', 'user-a', ' ')$$, '22023', null, 'blank organization name is rejected');
reset role;
select is((select count(*)::integer from public.organizations), 1, 'rejected sign-ins create nothing');
select is((select count(*)::integer from app_private.memberships), 1, 'rejected sign-ins add no membership');

-- Study version creation.
set local role service_role;
select throws_ok(format($$select * from public.create_study_version(%L, 'user-b', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def()), '42501', null, 'non-member cannot create a study');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, gen_random_uuid(), pg_temp.def()), '42501', null, 'unknown organization is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def(jsonb_build_object('questions', pg_temp.questions(21)))), '22023', null, '21 questions are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"questions":[]}')), '22023', null, 'zero questions are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def(jsonb_build_object('questions', pg_temp.questions(1, 'other')))), '22023', null, 'question kind other is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"questions":[{"id":"q1","text":"Q","kind":"discovery"}]}')), '22023', null, 'question without intentId is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"repetitions":4}')), '22023', null, 'repetitions 4 are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"repetitions":1.5}')), '22023', null, 'fractional repetitions are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"repetitions":"2"}')), '22023', null, 'string repetitions are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def(jsonb_build_object('competitors', pg_temp.competitors(11)))), '22023', null, '11 competitors are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"competitors":[{"id":"c","name":"C"}]}')), '22023', null, 'competitor without aliases is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"brand":{"id":"brand","name":" ","aliases":[]}}')), '22023', null, 'blank brand name is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"brand":{"name":"Acme","aliases":[]}}')), '22023', null, 'brand without id is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"brand":{"id":"brand","name":"Acme","aliases":[1]}}')), '22023', null, 'non-string alias is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"targetKeys":[]}')), '22023', null, 'empty targetKeys are rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def('{"market":""}')), '22023', null, 'blank market is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def(jsonb_build_object('market', E'\u00a0\u3000\ufeff'))), '22023', null, 'market of only Unicode whitespace is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def() - 'language'), '22023', null, 'missing language is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', ' ', 'Launch', %L)$$, pg_temp.org(), pg_temp.def()), '22023', null, 'blank brand name argument is rejected');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', ' ', %L)$$, pg_temp.org(), pg_temp.def()), '22023', null, 'blank study name argument is rejected');
select lives_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Edge', %L)$$, pg_temp.org(),
  pg_temp.def(jsonb_build_object('questions', pg_temp.questions(20, 'recognition'), 'competitors', pg_temp.competitors(10), 'repetitions', 3))),
  '20 questions, 10 competitors and 3 repetitions are accepted');

create temporary table created on commit drop as
  select * from public.create_study_version(pg_temp.org(), 'user-a', 'Acme', 'Launch', pg_temp.def());
reset role;
select is((select count(*)::integer from created), 1, 'one row of identifiers is returned');
select is((select organization_id from public.brands where id = (select brand_id from created)), pg_temp.org(), 'brand belongs to the organization');
select is((select name from public.brands where id = (select brand_id from created)), 'Acme', 'brand keeps its name');
select is((select brand_id from public.studies where id = (select study_id from created)), (select brand_id from created), 'study links to the brand');
select is((select name from public.studies where id = (select study_id from created)), 'Launch', 'study keeps its name');
select is((select study_id from public.study_versions where id = (select study_version_id from created)), (select study_id from created), 'version links to the study');
select is((select organization_id from public.study_versions where id = (select study_version_id from created)), pg_temp.org(), 'version belongs to the organization');
select is((select panel_version || '/' || method_version from public.study_versions where id = (select study_version_id from created)), 'panel-v1/method-v1', 'version records panel and method versions');
select is((select definition from public.study_versions where id = (select study_version_id from created)), pg_temp.def(), 'version stores the definition unchanged');
select is((select count(*)::integer from public.brands), 2, 'rejected creations wrote no brand');
select is((select count(*)::integer from public.study_versions), 2, 'rejected creations wrote no version');

update app_private.memberships set active = false where clerk_user_id = 'user-a';
set local role service_role;
select throws_ok($$select public.onboard_organization('dev_acme', 'user-a', 'Acme')$$, '42501', null, 'inactive member cannot sign in again');
select throws_ok(format($$select * from public.create_study_version(%L, 'user-a', 'Acme', 'Launch', %L)$$, pg_temp.org(), pg_temp.def()), '42501', null, 'inactive member cannot create a study');
reset role;
update app_private.memberships set active = true where clerk_user_id = 'user-a';

-- The browser role cannot call either command and reads only through RLS.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user-a","org_id":"dev_acme"}', true);
select throws_ok($$select public.onboard_organization('dev_other', 'user-a', 'Other')$$, '42501', null, 'authenticated cannot execute onboarding');
select throws_ok($$select * from public.create_study_version('00000000-0000-4000-8000-000000000000', 'user-a', 'Acme', 'Launch', '{}')$$, '42501', null, 'authenticated cannot execute study creation');
select is((select count(*)::integer from public.organizations where clerk_organization_id = 'dev_acme'), 1, 'member reads the organization');
select is((select count(*)::integer from public.study_versions), 2, 'member reads the created versions');
select set_config('request.jwt.claims', '{"sub":"user-b","org_id":"dev_acme"}', true);
select is((select count(*)::integer from public.organizations), 0, 'non-member reads no organization');
select is((select count(*)::integer from public.study_versions), 0, 'non-member reads no versions');
reset role;

select * from finish();
rollback;
