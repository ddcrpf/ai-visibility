# Tenant schema foundation

Implemented 2026-10-25 as M2 Task 1. Migration: `20261025090808_measurement_core.sql`.

## Reuse and ownership

Use the existing Supabase CLI and its Postgres 17 image, native composite foreign keys, RLS, SQL grants and pgTAP. Docker labels confirm the local database belongs to this repository's `AI_VISIBILITY` project. No legacy database was accessed or reset. Initial inspection found no application tables; the migration was applied with `supabase migration up --local` without a reset.

## Schema boundaries

- Public application tables: organizations, brands, studies, immutable study versions, measurement runs and tasks. Every public application table has RLS and authenticated SELECT-only grants.
- Private application tables: projected memberships and outbox events. Browser roles cannot read/write either table. The private schema is not an exposed API schema.
- Child relationships carry organization IDs and composite foreign keys, preventing a privileged writer from attaching one tenant's child to another tenant's parent.
- Study-version updates and deletes are rejected by a trigger, including privileged updates. Future retention/deletion work requires an explicit governed path; this migration does not implement account deletion.
- Tenant-scoped idempotency and logical-task uniqueness are database constraints. They do not yet implement request-payload conflict handling, atomic task/outbox creation, reservations or recovery.

## Membership predicate

The narrowly granted security-definer function has an empty fixed search path and reads only the trusted gateway's `request.jwt.claims`, the organization mapping and active projected membership. It accepts Clerk's legacy `org_id` and compact `o.id` organization ID; conflicting claims deny access. User-editable metadata grants nothing.

The database-only local image does not supply `auth.jwt()`, so the predicate uses native PostgreSQL request context directly rather than creating a fake auth helper. JWT signature, issuer, expiry and role validation must still be configured/tested in the managed identity integration. SQL tests simulate that trusted context; they are not an end-to-end authentication test.

`service_role` is a privileged backend identity and bypasses RLS. Its credential must never reach a browser. All future write commands must independently authorize actor/membership and validate plans/limits before writing. Public authenticated writes remain denied until those commands are implemented and tested.

Primary references checked 2026-10-25: [Clerk session claims](https://clerk.com/docs/guides/sessions/session-tokens), [Postgres 17 RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

## Verification

- Native Supabase pgTAP runner: 35 assertions passed on the real local database.
- Migration replay in a newly created disposable database: 35 assertions passed; only that newly created replay database was removed. No project reset was performed.
- Database lint for public/app_private: no schema errors or warnings reported.
- Manual catalog/grant review: all six public application tables have RLS; zero authenticated write grants and zero anonymous application-table grants. Test fixtures rolled back, leaving zero organization rows.
- Generated `database.types.ts` from the live local schema, without hand-written table types.
- Full unit/component regression: 66 tests passed; TypeScript and full ESLint passed.

Tests cover active-org switching, missing/revoked memberships and identity, conflicting/metadata claims, private-data and direct-write denial, cross-tenant relationships, immutable versions and basic uniqueness constraints. They do not establish command concurrency, 100-user capacity, outbox dispatch, worker restart/cancellation behavior, live providers or release readiness. Those remain M2 Tasks 2–3 and later milestones.
