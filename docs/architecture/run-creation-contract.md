# Durable measurement run creation

**Status:** Implemented and independently accepted locally, 2026-10-25. No hosted deployment or live identity verification is claimed.

## Behavior

The server receives a frozen `MeasurementPlan`, verified actor/active organization, client idempotency key, and versioned server-owned work-limit policy. It calls the PostgREST-reachable `public.create_measurement_run` wrapper, granted only to `service_role`; the wrapper delegates to the private implementation without exposing the `app_private` schema. The database rechecks active membership and study-version tenant ownership, validates task and policy bounds (including hard ceilings of 1,000 tasks, 100 questions, and 10 repetitions), derives a SHA-256 request identity, then inserts the queued run, its exact task rows, and one ID-only `measurement.run.requested` outbox event in the same transaction.

The derived identity includes actor, study version, policy, and effective plan. Planner candidate `runId` and generated task `key` values are omitted from the identity; task content is sorted by target/question/repetition before hashing. Persisted plans replace the candidate run ID with the database ID and rewrite each task key to the planner convention `JSON.stringify([durableRunId,targetKey,questionId,repetition])`, matching `measurement_tasks.task_key`. A retry with the same tenant/key and identity returns the original run ID without more rows. Reusing the key for a different effective request fails. PostgreSQL uniqueness serializes concurrent reservations; transaction failure removes all inserted rows.

The browser cannot call the RPC or directly mutate run/task/outbox data. The TypeScript adapter accepts a `TrustedRunContext` but does not establish its trust: the future authenticated server route must derive actor/organization from verified Clerk context and apply the server-owned policy. SQL pgTAP claim simulation is not real JWT validation. No service credential belongs in browser code.

## Reuse assessment

- Reused the existing frozen `MeasurementPlan`/`StudyRunPlan`, tenant-scoped schema and membership projection, generated Supabase client types, and Vitest conventions.
- Selected native PostgreSQL transaction semantics, unique constraints, JSONB normalization, a fixed-search-path restricted function, Supabase RPC, pgcrypto SHA-256, and installed pgTAP. These fit the existing stack and avoid extra runtime/dependency overhead.
- No new dependency, infrastructure, or provider/billing path was added. The function's trusted actor/org inputs require a verified server boundary; local database tests do not prove Clerk/JWT verification.

## Verification

The local database suite covers create/retry/conflict, membership, organization mismatch, missing/null/nonnumeric policy and plan fields, limits and crafted policy ceilings, PostgREST wrapper reachability and service-role/browser grants, normalized persisted identifiers, and rollback after run/task/outbox writes. Independent CTO verification passes 69 database assertions, a three-migration isolated replay, both two-connection races, a changed-policy conflict probe, 71 unit/component tests, typecheck, full ESLint and database lint. Regenerated database types exactly match the stored file. Catalog review confirms both RPC functions have fixed empty search paths and only postgres/service_role execution grants; no anonymous/authenticated application write grants remain. A separate disposable database in the verified local Supabase container replays migrations and pgTAP files. A two-connection script exercises same-key identical and conflicting races. It never resets the registered local database and drops only its own uniquely named replay database.

Remaining: authenticated route integration, real Clerk claim verification, hosted migration review, worker/outbox delivery and recovery, and M7 capacity validation.
