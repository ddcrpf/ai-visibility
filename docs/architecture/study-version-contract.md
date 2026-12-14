# Versioned study boundary

Implemented 2026-10-25 as release-plan R1-STUDY. This is an in-memory domain contract, not a persisted study service or authorization layer.

## Reuse decision

Reuse the existing measurement planner/eligibility registry and Vitest. Native detached objects plus `Object.freeze` provide immutable run inputs without a new validation, state-management or hashing dependency. This keeps the existing M1 connector/harness contracts compatible.

## Contract

- `createStudyVersion(unknown, registry, trustedLimits)` validates study/organization/brand/panel/method identities, scope, repetitions, questions, intent identity and question kind.
- A question ID is a stable wording identifier. Several wordings may share an intent; one intent cannot mix discovery and recognition probes. This metadata does not itself establish that the wording is unbranded or human-reviewed.
- Trusted limits bound question count, repetitions and total tasks. Extra client fields cannot replace those limits. Future commands must derive limits from server policy, not browser input.
- Eligible target configurations and explicit unavailable selections are captured at study creation; later registry edits do not alter a study. A baseline with no eligible target is rejected.
- Snapshots detach caller-owned data and freeze nested questions, targets, capability arrays and unavailable reasons. A run plan includes the exact study snapshot and deterministic existing task keys.
- `planStudyRun` checks organization-scope consistency and reapplies current trusted limits. Its organization input must already come from authenticated server context. This check is not membership authorization or a substitute for tenant RLS.

## Next integration

M2 must persist a unique immutable version and enforce organization/brand ownership, command authorization, idempotency and durable execution in Postgres. Loading stored snapshots requires schema/provenance validation; do not rebuild an old study against the current provider registry. Analysis must keep recognition probes out of discovery metrics using the retained question metadata.

No database table, endpoint, provider adapter, billing/spend guard or report-scoring implementation is introduced by this module.

## Verification

20 new behavior checks cover malformed input, versions, intent/kind separation, detached/frozen nested state, deterministic run plans, trusted work limits, target eligibility and organization mismatch. Full suite: 66 tests across 14 files passed; TypeScript, full ESLint and tracked diff whitespace checks passed. No database, browser, build or live-provider verification is claimed here.
