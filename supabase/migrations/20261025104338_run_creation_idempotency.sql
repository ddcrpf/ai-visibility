-- The caller is a trusted server boundary: it derives actor/org from verified identity.
-- This function still rechecks active membership and never trusts a caller hash.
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
  v_task_count integer;
  v_question_count integer;
  v_max_tasks integer;
  v_max_questions integer;
  v_max_repetitions integer;
  v_request_hash text;
  v_run_id uuid;
  v_existing_hash text;
  v_inserted boolean := false;
begin
  if p_actor_id is null or btrim(p_actor_id) = ''
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 200
     or jsonb_typeof(p_plan) <> 'object' or jsonb_typeof(p_policy) <> 'object'
     or p_policy ->> 'version' <> 'measurement-limits-v1'
     or (p_policy ->> 'maxTasks') !~ '^[1-9][0-9]*$'
     or (p_policy ->> 'maxQuestions') !~ '^[1-9][0-9]*$'
     or (p_policy ->> 'maxRepetitions') !~ '^[1-9][0-9]*$' then
    raise exception 'Invalid measurement plan' using errcode = 'P0001';
  end if;
  v_max_tasks := (p_policy ->> 'maxTasks')::integer;
  v_max_questions := (p_policy ->> 'maxQuestions')::integer;
  v_max_repetitions := (p_policy ->> 'maxRepetitions')::integer;
  -- Policy values are configurable within hard server-side ceilings; crafted RPC JSON cannot lift them.
  if v_max_tasks > 1000 or v_max_questions > 100 or v_max_repetitions > 10 then
    raise exception 'Work limit policy exceeds server ceiling' using errcode = 'P0001';
  end if;
  if p_plan ->> 'organizationId' is distinct from p_organization_id::text
     or p_plan ->> 'studyVersionId' is distinct from p_study_version_id::text
     or jsonb_typeof(p_plan -> 'tasks') <> 'array'
     or jsonb_typeof(p_plan -> 'targets') <> 'array'
     or jsonb_array_length(p_plan -> 'targets') = 0 then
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
  for v_task in select value from jsonb_array_elements(v_tasks) loop
    if jsonb_typeof(v_task) <> 'object'
       or nullif(btrim(v_task ->> 'targetKey'), '') is null
       or nullif(btrim(v_task ->> 'questionId'), '') is null
       or nullif(v_task ->> 'questionText', '') is null
       or (v_task ->> 'repetition') !~ '^[1-9][0-9]*$'
       or (v_task ->> 'repetition')::integer > v_max_repetitions
       or not exists (select 1 from jsonb_array_elements(p_plan -> 'targets') as tx(value) where tx.value ->> 'key' = v_task ->> 'targetKey') then
      raise exception 'Invalid measurement task' using errcode = 'P0001';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(v_tasks) with ordinality a(value, ordinality)
    join jsonb_array_elements(v_tasks) with ordinality b(value, ordinality)
      on a.value ->> 'targetKey' = b.value ->> 'targetKey'
     and a.value ->> 'questionId' = b.value ->> 'questionId'
     and a.value ->> 'repetition' = b.value ->> 'repetition'
    where a.ordinality < b.ordinality
  ) then
    raise exception 'Duplicate logical measurement task' using errcode = 'P0001';
  end if;

  -- Candidate run IDs and planner-derived task keys vary on retry; business inputs and policy do not.
  select jsonb_agg(value - 'key' order by value ->> 'targetKey', value ->> 'questionId', (value ->> 'repetition')::integer)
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
    insert into public.measurement_tasks (
      organization_id, run_id, task_key, target_key, question_id, repetition, input
    ) values (
      p_organization_id, v_run_id,
      jsonb_build_array(v_task ->> 'targetKey', v_task ->> 'questionId', v_task ->> 'repetition')::text,
      v_task ->> 'targetKey', v_task ->> 'questionId', (v_task ->> 'repetition')::integer,
      jsonb_build_object('questionText', v_task ->> 'questionText')
    );
  end loop;
  insert into app_private.outbox_events (organization_id, run_id, event_type, payload)
  values (p_organization_id, v_run_id, 'measurement.run.requested', jsonb_build_object('run_id', v_run_id));
  return query select v_run_id, true;
end;
$$;

revoke all on function app_private.create_measurement_run(uuid, text, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function app_private.create_measurement_run(uuid, text, uuid, text, jsonb, jsonb) to service_role;
