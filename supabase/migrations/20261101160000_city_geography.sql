-- India city geography (G1). A report in market IN measures 1-7 launch cities; the planner creates one task per
-- question x target x city and the connectors send the city as the web-search user location. Plans and study
-- definitions without `cities` keep their previous meaning, so earlier runs, idempotent retries and request hashes
-- are unchanged. The launch list must match src/server/measurement/cities.ts.

create function app_private.is_launch_city(p_city text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_city in ('delhi', 'mumbai', 'bengaluru', 'hyderabad', 'chennai', 'kolkata', 'pune'), false)
$$;
revoke all on function app_private.is_launch_city(text) from public, anon, authenticated, service_role;

-- 1..7 distinct launch cities, only in market IN (mirrors isValidCitySelection and the planner).
create function app_private.is_valid_city_selection(p_cities jsonb, p_market jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if p_market is distinct from '"IN"'::jsonb or jsonb_typeof(p_cities) is distinct from 'array'
     or jsonb_array_length(p_cities) not between 1 and 7 then
    return false;
  end if;
  return not exists (select 1 from jsonb_array_elements(p_cities) c
      where jsonb_typeof(c) <> 'string' or not app_private.is_launch_city(c #>> '{}'))
    and (select count(distinct c) from jsonb_array_elements(p_cities) c) = jsonb_array_length(p_cities);
end;
$$;
revoke all on function app_private.is_valid_city_selection(jsonb, jsonb) from public, anon, authenticated, service_role;

alter table public.measurement_tasks
  add column city text check (city is null or app_private.is_launch_city(city));

-- Optional cities: when present they must be a valid selection for market IN.
create or replace function app_private.is_valid_study_definition(p_definition jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_definition) is distinct from 'object' then return false; end if;
  if not app_private.is_study_text(p_definition->'market') or not app_private.is_study_text(p_definition->'language') then
    return false;
  end if;
  if jsonb_typeof(p_definition->'repetitions') is distinct from 'number' then return false; end if;
  if (p_definition->>'repetitions')::numeric not in (1, 2, 3) then return false; end if;
  return app_private.is_study_entity(p_definition->'brand')
    and app_private.is_study_array(p_definition->'competitors', 0, 10, 'entity')
    and app_private.is_study_array(p_definition->'questions', 1, 20, 'question')
    and app_private.is_study_array(p_definition->'targetKeys', 1, 2147483647, 'text')
    and (not p_definition ? 'cities' or app_private.is_valid_city_selection(p_definition->'cities', p_definition->'market'));
end;
$$;
revoke all on function app_private.is_valid_study_definition(jsonb) from public, anon, authenticated, service_role;

-- Same contract as 20261025105147 plus cities: a plan with `cities` must give every task one of them, the task key
-- and logical identity include the city, and the city is stored on the task row and its input.
create or replace function app_private.create_measurement_run(
  p_organization_id uuid,
  p_actor_id text,
  p_study_version_id uuid,
  p_idempotency_key text,
  p_plan jsonb,
  p_policy jsonb
)
returns table (run_id uuid, created boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task jsonb;
  v_tasks jsonb;
  v_persisted_tasks jsonb := '[]'::jsonb;
  v_persisted_plan jsonb;
  v_task_key text;
  v_task_count integer;
  v_question_count integer;
  v_max_tasks integer;
  v_max_questions integer;
  v_max_repetitions integer;
  v_request_hash text;
  v_run_id uuid;
  v_existing_hash text;
  v_inserted boolean := false;
  v_has_cities boolean := p_plan ? 'cities';
begin
  if p_actor_id is null or btrim(p_actor_id) = ''
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 200
     or jsonb_typeof(p_plan) is distinct from 'object'
     or jsonb_typeof(p_policy) is distinct from 'object'
     or p_policy ->> 'version' is distinct from 'measurement-limits-v1'
     or jsonb_typeof(p_policy -> 'maxTasks') is distinct from 'number'
     or jsonb_typeof(p_policy -> 'maxQuestions') is distinct from 'number'
     or jsonb_typeof(p_policy -> 'maxRepetitions') is distinct from 'number'
     or coalesce(p_policy ->> 'maxTasks', '') !~ '^[1-9][0-9]*$'
     or coalesce(p_policy ->> 'maxQuestions', '') !~ '^[1-9][0-9]*$'
     or coalesce(p_policy ->> 'maxRepetitions', '') !~ '^[1-9][0-9]*$' then
    raise exception 'Invalid measurement plan' using errcode = 'P0001';
  end if;
  v_max_tasks := (p_policy ->> 'maxTasks')::integer;
  v_max_questions := (p_policy ->> 'maxQuestions')::integer;
  v_max_repetitions := (p_policy ->> 'maxRepetitions')::integer;
  if v_max_tasks > 1000 or v_max_questions > 100 or v_max_repetitions > 10 then
    raise exception 'Work limit policy exceeds server ceiling' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_plan -> 'runId') is distinct from 'string'
     or nullif(btrim(p_plan ->> 'runId'), '') is null
     or p_plan ->> 'organizationId' is distinct from p_organization_id::text
     or p_plan ->> 'studyVersionId' is distinct from p_study_version_id::text
     or jsonb_typeof(p_plan -> 'tasks') is distinct from 'array'
     or jsonb_typeof(p_plan -> 'targets') is distinct from 'array' then
    raise exception 'Invalid measurement plan' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_plan -> 'targets') = 0 then
    raise exception 'Invalid measurement plan' using errcode = 'P0001';
  end if;
  if v_has_cities and not app_private.is_valid_city_selection(p_plan -> 'cities', p_plan -> 'market') then
    raise exception 'Invalid measurement plan' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from app_private.memberships m
    where m.organization_id = p_organization_id
      and m.clerk_user_id = p_actor_id and m.active
  ) then
    raise exception 'Organization membership required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.study_versions sv
    where sv.id = p_study_version_id and sv.organization_id = p_organization_id
  ) then
    raise exception 'Study version not found for organization' using errcode = 'P0002';
  end if;

  v_tasks := p_plan -> 'tasks';
  v_task_count := jsonb_array_length(v_tasks);
  select count(distinct t.value ->> 'questionId') into v_question_count
  from jsonb_array_elements(v_tasks) as t(value);
  if v_task_count < 1 or v_task_count > v_max_tasks
     or v_question_count < 1 or v_question_count > v_max_questions then
    raise exception 'Measurement work limit exceeded' using errcode = 'P0001';
  end if;

  for v_task in select value from jsonb_array_elements(v_tasks) as x(value) loop
    if jsonb_typeof(v_task) is distinct from 'object'
       or nullif(btrim(v_task ->> 'targetKey'), '') is null
       or nullif(btrim(v_task ->> 'questionId'), '') is null
       or nullif(v_task ->> 'questionText', '') is null
       or jsonb_typeof(v_task -> 'repetition') is distinct from 'number'
       or coalesce(v_task ->> 'repetition', '') !~ '^[1-9][0-9]*$' then
      raise exception 'Invalid measurement task' using errcode = 'P0001';
    end if;
    if v_has_cities is distinct from (v_task ? 'city')
       or (v_has_cities and (jsonb_typeof(v_task -> 'city') is distinct from 'string'
         or not (p_plan -> 'cities') @> jsonb_build_array(v_task -> 'city'))) then
      raise exception 'Invalid measurement task' using errcode = 'P0001';
    end if;
    if (v_task ->> 'repetition')::numeric > v_max_repetitions then
      raise exception 'Measurement work limit exceeded' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from jsonb_array_elements(p_plan -> 'targets') as tx(value)
      where tx.value ->> 'key' = v_task ->> 'targetKey'
    ) then
      raise exception 'Invalid measurement task' using errcode = 'P0001';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(v_tasks) with ordinality a(value, ordinality)
    join jsonb_array_elements(v_tasks) with ordinality b(value, ordinality)
      on a.value ->> 'targetKey' = b.value ->> 'targetKey'
     and a.value ->> 'questionId' = b.value ->> 'questionId'
     and a.value ->> 'repetition' = b.value ->> 'repetition'
     and a.value ->> 'city' is not distinct from b.value ->> 'city'
    where a.ordinality < b.ordinality
  ) then
    raise exception 'Duplicate logical measurement task' using errcode = 'P0001';
  end if;

  -- Exclude planner-generated identifiers from the effective request identity.
  select jsonb_agg(value - 'key' order by value ->> 'targetKey', value ->> 'questionId', (value ->> 'repetition')::integer, value ->> 'city')
    into v_tasks from jsonb_array_elements(v_tasks) as x(value);
  v_request_hash := encode(extensions.digest(convert_to(jsonb_build_object(
    'actorId', p_actor_id,
    'studyVersionId', p_study_version_id,
    'policy', p_policy,
    'plan', jsonb_set(p_plan - 'runId', '{tasks}', coalesce(v_tasks, '[]'::jsonb))
  )::text, 'UTF8'), 'sha256'), 'hex');

  insert into public.measurement_runs (
    organization_id, study_version_id, requested_by, idempotency_key, request_hash,
    task_limit, plan
  ) values (
    p_organization_id, p_study_version_id, p_actor_id, p_idempotency_key, v_request_hash,
    v_max_tasks, p_plan
  ) on conflict (organization_id, idempotency_key) do nothing
  returning id into v_run_id;
  v_inserted := v_run_id is not null;

  if not v_inserted then
    select r.id, r.request_hash into v_run_id, v_existing_hash
    from public.measurement_runs r
    where r.organization_id = p_organization_id and r.idempotency_key = p_idempotency_key
    for update;
    if v_existing_hash is distinct from v_request_hash then
      raise exception 'Idempotency key reused with different request' using errcode = '23505';
    end if;
    return query select v_run_id, false;
    return;
  end if;

  for v_task in select value from jsonb_array_elements(p_plan -> 'tasks') as x(value) loop
    v_task_key := format('[%s,%s,%s,%s%s]',
      to_json(v_run_id::text), to_json(v_task ->> 'targetKey'),
      to_json(v_task ->> 'questionId'), (v_task ->> 'repetition'),
      case when v_has_cities then ',' || to_json(v_task ->> 'city')::text else '' end);
    v_persisted_tasks := v_persisted_tasks || jsonb_build_array(
      (v_task - 'key') || jsonb_build_object('key', v_task_key)
    );
    insert into public.measurement_tasks (
      organization_id, run_id, task_key, target_key, question_id, repetition, city, input
    ) values (
      p_organization_id, v_run_id, v_task_key,
      v_task ->> 'targetKey', v_task ->> 'questionId', (v_task ->> 'repetition')::integer, v_task ->> 'city',
      jsonb_strip_nulls(jsonb_build_object('questionText', v_task ->> 'questionText', 'city', v_task ->> 'city'))
    );
  end loop;

  v_persisted_plan := jsonb_set(
    jsonb_set(p_plan, '{runId}', to_jsonb(v_run_id::text)),
    '{tasks}', v_persisted_tasks
  );
  update public.measurement_runs r set plan = v_persisted_plan where r.id = v_run_id;

  insert into app_private.outbox_events (organization_id, run_id, event_type, payload)
  values (p_organization_id, v_run_id, 'measurement.run.requested', jsonb_build_object('run_id', v_run_id));
  return query select v_run_id, true;
end;
$$;

revoke all on function app_private.create_measurement_run(uuid, text, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function app_private.create_measurement_run(uuid, text, uuid, text, jsonb, jsonb) to service_role;
