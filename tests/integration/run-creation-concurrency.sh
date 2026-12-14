#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
container="supabase_db_AI_VISIBILITY"
labels="$(docker inspect --format '{{json .Config.Labels}}' "$container")"
case "$labels" in
  *'"com.supabase.cli.project":"AI_VISIBILITY"'*) ;;
  *) echo "Refusing database work: container ownership labels mismatch" >&2; exit 2 ;;
esac
db_name="m2task2_replay_$$"
db_created=0
scratch="$(mktemp -d)"
cleanup() {
  if [[ "$db_created" == 1 ]]; then
    docker exec "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $db_name" >/dev/null
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT

docker exec "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $db_name" >/dev/null
db_created=1
docker exec "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -c 'CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;' >/dev/null
for migration in "$root"/supabase/migrations/*.sql; do
  docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 < "$migration" > "$scratch/$(basename "$migration").log"
done
docker exec "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions' >/dev/null
for test_file in "$root"/supabase/tests/measurement_rls.test.sql "$root"/supabase/tests/run_creation.test.sql "$root"/supabase/tests/worker_recovery.test.sql; do
  docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -X -f - < "$test_file" > "$scratch/$(basename "$test_file").log"
  if rg -q 'not ok' "$scratch/$(basename "$test_file").log"; then
    cat "$scratch/$(basename "$test_file").log" >&2
    exit 1
  fi
done

docker exec "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -c "
create function public.task2_pause_run_insert() returns trigger language plpgsql as \$\$ begin perform pg_sleep(0.3); return new; end \$\$;
create trigger task2_pause_run_insert before insert on public.measurement_runs for each row execute function public.task2_pause_run_insert();
insert into public.organizations(id,clerk_organization_id,name) values ('11111111-1111-4111-8111-111111111111','clerk-org-a','A');
insert into app_private.memberships(organization_id,clerk_user_id,role) values ('11111111-1111-4111-8111-111111111111','user-a','owner');
insert into public.brands(id,organization_id,name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','A');
insert into public.studies(id,organization_id,brand_id,name) values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
insert into public.study_versions(id,organization_id,study_id,panel_version,method_version,definition) values ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','1','1','{}');
" >/dev/null

cat > "$scratch/call-one.sql" <<'SQL'
select run_id || ':' || created from public.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','parallel-key',
 '{"runId":"candidate-one","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"test","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"one","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
SQL
cat > "$scratch/call-two.sql" <<'SQL'
select run_id || ':' || created from public.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','parallel-key',
 '{"runId":"candidate-two","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"test","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"two","targetKey":"target","questionId":"q1","questionText":"Question","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
SQL

docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -At -f - < "$scratch/call-one.sql" > "$scratch/one.out" &
pid_one=$!
docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -At -f - < "$scratch/call-two.sql" > "$scratch/two.out" &
pid_two=$!
wait "$pid_one"
wait "$pid_two"
one="$(cat "$scratch/one.out")"
two="$(cat "$scratch/two.out")"
[[ "${one%%:*}" == "${two%%:*}" ]]
[[ "$one" == *":true"* || "$two" == *":true"* ]]
[[ "$one" == *":false"* || "$two" == *":false"* ]]
counts="$(docker exec "$container" psql -U postgres -d "$db_name" -At -c "select (select count(*) from public.measurement_runs where idempotency_key='parallel-key') || '|' || (select count(*) from public.measurement_tasks t join public.measurement_runs r on r.id=t.run_id where r.idempotency_key='parallel-key') || '|' || (select count(*) from app_private.outbox_events o join public.measurement_runs r on r.id=o.run_id where r.idempotency_key='parallel-key')")"
[[ "$counts" == "1|1|1" ]]
cat > "$scratch/call-conflict.sql" <<'SQL'
select run_id || ':' || created from public.create_measurement_run(
 '11111111-1111-4111-8111-111111111111','user-a','55555555-5555-4555-8555-555555555555','parallel-conflict',
 '{"runId":"candidate-conflict-one","organizationId":"11111111-1111-4111-8111-111111111111","studyVersionId":"55555555-5555-4555-8555-555555555555","market":"US","language":"en","targets":[{"key":"target","connectorId":"test","connectorVersion":"1"}],"unavailable":[],"tasks":[{"key":"one","targetKey":"target","questionId":"q1","questionText":"Question A","repetition":1}]}'::jsonb,
 '{"version":"measurement-limits-v1","maxTasks":10,"maxQuestions":5,"maxRepetitions":3}'::jsonb);
SQL
sed 's/parallel-conflict/parallel-conflict/; s/Question A/Question B/; s/candidate-conflict-one/candidate-conflict-two/' "$scratch/call-conflict.sql" > "$scratch/call-conflict-two.sql"
docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -f - < "$scratch/call-conflict.sql" > "$scratch/conflict-one.out" 2>&1 &
pid_one=$!
docker exec -i "$container" psql -U postgres -d "$db_name" -v ON_ERROR_STOP=1 -f - < "$scratch/call-conflict-two.sql" > "$scratch/conflict-two.out" 2>&1 &
pid_two=$!
set +e
wait "$pid_one"; status_one=$?
wait "$pid_two"; status_two=$?
set -e
if [[ "$status_one" == "$status_two" ]]; then echo "Expected one successful and one conflicting concurrent request" >&2; exit 1; fi
rg -q 'Idempotency key reused with different request' "$scratch/conflict-one.out" "$scratch/conflict-two.out"
conflict_count="$(docker exec "$container" psql -U postgres -d "$db_name" -At -c "select count(*) from public.measurement_runs where idempotency_key='parallel-conflict'")"
[[ "$conflict_count" == "1" ]]
printf 'clean replay: measurement_rls, run_creation and worker_recovery pgTAP files passed (rollback fixtures)\n'
printf 'identical race: two connections returned %s ; %s ; persisted run|task|outbox=%s\n' "$one" "$two" "$counts"
printf 'conflicting race: one connection accepted, one rejected; persisted runs=%s\n' "$conflict_count"
