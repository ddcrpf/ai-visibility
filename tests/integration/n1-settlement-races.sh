#!/usr/bin/env bash
# Two-connection settlement races in a new disposable database: old lease vs reclaim, completion vs cancellation,
# and duplicate/contradictory completion. Checks one valid publisher, stale rejection and no deadlocks.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
container="supabase_db_AI_VISIBILITY"
trials="${TRIALS:-20}"
labels="$(docker inspect --format '{{json .Config.Labels}}' "$container")"
case "$labels" in
  *'"com.supabase.cli.project":"AI_VISIBILITY"'*'"com.supabase.cli.workdir":"'"$root"'"'*) ;;
  *) echo "Refusing database work: container ownership labels mismatch" >&2; exit 2 ;;
esac
db_name="n1_races_$$"
db_created=0
scratch="$(mktemp -d)"
cleanup() {
  if [[ "$db_created" == 1 ]]; then
    docker exec "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $db_name" >/dev/null
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT

q() { docker exec "$container" psql -U postgres -d "$db_name" -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

docker exec "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $db_name" >/dev/null
db_created=1
q 'CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;' >/dev/null
for migration in "$root"/supabase/migrations/*.sql; do
  docker exec -i "$container" psql -U postgres -d "$db_name" -q -v ON_ERROR_STOP=1 < "$migration" >/dev/null
done

org=11111111-1111-4111-8111-111111111111
version=55555555-5555-4555-8555-555555555555
q "insert into public.organizations(id,clerk_organization_id,name) values ('$org','clerk-a','A');
insert into app_private.memberships(organization_id,clerk_user_id,role) values ('$org','user-a','owner');
insert into public.brands(id,organization_id,name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','$org','A');
insert into public.studies(id,organization_id,brand_id,name) values ('33333333-3333-4333-8333-333333333333','$org','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
insert into public.study_versions(id,organization_id,study_id,panel_version,method_version,definition) values ('$version','$org','33333333-3333-4333-8333-333333333333','1','1','{}');
update app_private.worker_limits set global_concurrency=100,provider_concurrency=100,tenant_concurrency=100,run_concurrency=100,lease_seconds=60 where singleton;" >/dev/null

# Creates a run with $2 tasks and leases the first; prints "task_id|lease_token|run_id".
lease_new_task() {
  local run_id
  run_id="$(q "select run_id from public.create_measurement_run('$org','user-a','$version','$1',
    jsonb_build_object('runId','$1','organizationId','$org','studyVersionId','$version','market','US','language','en',
      'targets',jsonb_build_array(jsonb_build_object('key','t','connectorId','fake','connectorVersion','1')),
      'tasks',(select jsonb_agg(jsonb_build_object('key','k'||i,'targetKey','t','questionId','q'||i,'questionText','Q','repetition',1)) from generate_series(1,$2) i)),
    '{\"version\":\"measurement-limits-v1\",\"maxTasks\":5,\"maxQuestions\":5,\"maxRepetitions\":3}'::jsonb)")"
  q "update public.measurement_tasks set available_at=clock_timestamp()+interval '1 day' where run_id='$run_id' and question_id<>'q1'" >/dev/null
  q "select task_id||'|'||lease_token||'|'||run_id from public.claim_measurement_tasks(10) where run_id='$run_id'"
}
settle_sql() { # task token observation-text
  echo "set role service_role; select public.settle_measurement_attempt('$1','$2',1,'completed',null,null,'{}','{\"inputTokens\":1}','{\"answerText\":\"$3\"}');"
}

# 1. Old lease vs reclaim: the lease expires around the moment both connections act.
published=0; reclaimed=0; stale=0
for i in $(seq 1 "$trials"); do
  IFS='|' read -r task token run <<<"$(lease_new_task "lease-$i" 1)"
  q "update public.measurement_tasks set lease_expires_at=clock_timestamp()+interval '$(( 250 + (i * 37) % 300 )) milliseconds' where id='$task'" >/dev/null
  (q "select pg_sleep(0.3); $(settle_sql "$task" "$token" old)" > "$scratch/l1" 2>&1 || true) &
  (q "select pg_sleep(0.3); set role service_role; begin; select recovered_tasks from public.reconcile_measurement_work(10);
      reset role; update public.measurement_tasks set available_at=clock_timestamp() where id='$task' and status='queued'; set role service_role;
      select count(*) from public.claim_measurement_tasks(10) where task_id='$task'; commit;" > "$scratch/l2" 2>&1 || true) &
  wait
  grep -qi 'error' "$scratch/l1" "$scratch/l2" && { cat "$scratch/l1" "$scratch/l2"; fail "lease race $i errored"; }
  settle="$(tail -1 "$scratch/l1")"; claimed="$(tail -1 "$scratch/l2")"
  state="$(q "select t.status||'|'||(select count(*) from public.measurement_task_attempts a where a.task_id=t.id)||'|'||(select count(*) from public.measurement_observations o where o.task_id=t.id) from public.measurement_tasks t where t.id='$task'")"
  if [[ "$settle" == t ]]; then
    [[ "$state" == "completed|1|1" && "$claimed" == 0 ]] || fail "lease race $i: settle=t claim=$claimed state=$state"
    published=$((published+1))
  else
    [[ "$state" != completed* && "$state" == *"|0|0" ]] || fail "lease race $i: settle=$settle state=$state"
    [[ "$claimed" == 1 ]] && reclaimed=$((reclaimed+1)) || stale=$((stale+1))
  fi
done
echo "lease-vs-reclaim: trials=$trials old-fence-published=$published reclaimed=$reclaimed stale-rejected-unreclaimed=$stale"
(( published > 0 && reclaimed > 0 )) || fail "lease race did not exercise both orders"

# 2. Completion vs cancellation on a run with one leased and one queued task.
for i in $(seq 1 "$trials"); do
  IFS='|' read -r task token run <<<"$(lease_new_task "cancel-$i" 2)"
  (q "select pg_sleep(0.0$(( i % 5 ))); $(settle_sql "$task" "$token" done)" > "$scratch/c1" 2>&1 || true) &
  (q "select pg_sleep(0.0$(( (i + 2) % 5 ))); set role service_role; select public.cancel_measurement_run('$run','$org');" > "$scratch/c2" 2>&1 || true) &
  wait
  grep -qi 'error' "$scratch/c1" "$scratch/c2" && { cat "$scratch/c1" "$scratch/c2"; fail "cancel race $i errored"; }
  [[ "$(tail -1 "$scratch/c1")|$(tail -1 "$scratch/c2")" == "t|t" ]] || fail "cancel race $i: results $(tail -1 "$scratch/c1")/$(tail -1 "$scratch/c2")"
  state="$(q "select r.status||'|'||(select string_agg(status,',' order by question_id) from public.measurement_tasks where run_id=r.id)||'|'||(select count(*) from public.measurement_observations o join public.measurement_tasks t on t.id=o.task_id where t.run_id=r.id) from public.measurement_runs r where r.id='$run'")"
  [[ "$state" == "cancelled|completed,cancelled|1" ]] || fail "cancel race $i: state=$state"
done
echo "completion-vs-cancellation: trials=$trials all settled once, run cancelled, one observation"

# 3. Duplicate completion: identical payloads both acknowledge; contradictory payloads have one winner.
for i in $(seq 1 "$trials"); do
  IFS='|' read -r task token run <<<"$(lease_new_task "dup-$i" 1)"
  second=same; (( i % 2 == 0 )) && second=other
  (q "$(settle_sql "$task" "$token" same)" > "$scratch/d1" 2>&1 || true) &
  (q "$(settle_sql "$task" "$token" "$second")" > "$scratch/d2" 2>&1 || true) &
  wait
  grep -qi 'deadlock' "$scratch/d1" "$scratch/d2" && fail "duplicate race $i deadlocked"
  results="$(tail -1 "$scratch/d1")|$(tail -1 "$scratch/d2")"
  if [[ "$second" == same ]]; then
    [[ "$results" == "t|t" ]] || fail "identical duplicate $i: $results"
  else
    conflicts="$(grep -c 'Contradictory settlement replay' "$scratch/d1" "$scratch/d2" | awk -F: '{s+=$2} END {print s}')"
    [[ "$conflicts" == 1 && "$results" == *t* ]] || { cat "$scratch/d1" "$scratch/d2"; fail "contradictory duplicate $i: $results"; }
  fi
  state="$(q "select t.status||'|'||(select count(*) from public.measurement_task_attempts a where a.task_id=t.id)||'|'||(select count(*) from public.measurement_observations o where o.task_id=t.id) from public.measurement_tasks t where t.id='$task'")"
  [[ "$state" == "completed|1|1" ]] || fail "duplicate race $i: state=$state"
done
echo "duplicate-completion: trials=$trials one selected observation each; contradictory replays rejected"
echo "PASS: no deadlocks, one valid publisher per task"
