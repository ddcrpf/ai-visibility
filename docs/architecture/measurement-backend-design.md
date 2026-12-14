# AI Visibility Measurement Backend Design

**Status:** Development architecture proposal, 2026-10-20  
**Scope:** The measurement backend and its connection to the existing dashboard. This project is still in development: schema replacement and destructive local migrations are acceptable when they improve the design, after checking for valuable data.  

## Intent

Let a customer choose one or more supported AI measurement targets, run a repeatable brand study, and inspect trustworthy results. A new target should require a connector and capability declaration, not a rewrite of orchestration, scoring, storage, or dashboard queries. The first end-to-end development milestone is one customer completing a real, auditable Rapid Report across OpenAI and Anthropic API-backed targets.

The system must support global markets and languages without assuming every provider is available in every region. It must preserve tenant isolation, control per-run cost, recover from partial failure, and distinguish API-generated evidence from actual consumer-product observations.

## Essential distinction

Keep these concepts separate:

| Concept | Meaning | Example |
| --- | --- | --- |
| Measurement target | The experience or channel the report describes | OpenAI web-search API, Claude web-search API, Google AI Overviews |
| Collection connector | How observations are obtained | OpenAI Responses API, Anthropic Messages API, licensed feed |
| Analysis engine | Model or code that classifies observations | Versioned extraction rules plus a chosen analysis model |
| Owner-data connector | First-party outcome data, not an answer sample | Search Console, GA4 |

An official model API does not by itself reproduce the ChatGPT or Claude consumer interface. Until we have validated calibration or licensed observations, label API-backed metrics as API-backed estimates. The approved product design's general “calibrated estimate” label applies only when a current, documented calibration actually supports it. Google AI Overviews must remain unavailable as an answer-level measurement target until an approved source exists. Search Console owner data may provide a separate Google AI-feature outcome signal where supported, but it is not an answer or citation feed.

## Architecture

Use a modular TypeScript backend in the existing Next.js repository. Next.js handles authenticated commands and server-rendered report reads; durable workers do discovery and measurement. Supabase Postgres stores the control state, normalized observations, and report snapshots. Private object storage holds raw provider payloads with a short retention policy. Inngest coordinates jobs, while the database remains the source of truth for run state and idempotency. Avoid separate deployable microservices until operational evidence warrants them.

```mermaid
flowchart LR
    UI[Next.js app] --> API[Authenticated command and report API]
    API --> DB[(Postgres: studies, runs, observations, snapshots)]
    API --> OUTBOX[Transactional outbox]
    OUTBOX --> JOBS[Durable workflow]
    JOBS --> PLAN[Planner and capability registry]
    PLAN --> BUDGET[Run quotas; validated spend guard]
    BUDGET --> OA[OpenAI connector]
    BUDGET --> CA[Anthropic connector]
    BUDGET --> GF[Approved Google feed, when available]
    OA --> RAW[(Private raw payload storage)]
    CA --> RAW
    GF --> RAW
    OA --> NORM[Normalize and classify]
    CA --> NORM
    GF --> NORM
    JOBS --> OBS[Langfuse: run and LLM traces]
    OA --> OBS
    CA --> OBS
    NORM --> DB
    DB --> SCORE[Versioned scoring and quality gates]
    SCORE --> DB
    DB --> API
```

The workflow payload carries internal IDs, not customer prompts, brand details, credentials, or raw model output. The worker resolves those from tenant-scoped storage after authorization. The outbox ensures that a committed run is eventually dispatched even if event publishing fails. Inngest's event deduplication is time-bounded, so unique database keys and idempotent state transitions are still required.

## Repository, schema, and deployment

Keep one Git repository and one TypeScript application for now. The existing Next.js app remains the deployable unit: authenticated API routes and server-rendered reads live beside the UI; measurement contracts, connectors, orchestration, and repositories live in small `src/server/` modules; Inngest functions are exposed through the app's `/api/inngest` route. Put Supabase CLI configuration, SQL migrations, and development seed data under `supabase/` at the application repository root. Do not add Turborepo/Nx, a separate Python service, Docker images, or Kubernetes while there is only one application and a hosted workflow runner.

Treat versioned SQL migrations in Git as the schema source of truth. Each change includes tables, indexes, constraints, RLS policies, grants, and storage policy changes as needed. Develop against a local Supabase stack, test a reset from an empty database and tenant-isolation policies, and generate TypeScript database types after schema changes. Apply migrations to a hosted development project from the checked-in files; do not make remote Dashboard edits that bypass migration history. In development we may replace a flawed schema and reset disposable local data. Once customer data exists, use additive changes and a staged backfill before removing old columns or tables.

Build and verify the entire backend locally first. Keep only one hosted environment, named **staging**, when the local end-to-end path is ready: one Supabase project, one Vercel deployment, one Inngest environment, and one Langfuse project. Pushing code to GitHub now is version control and collaboration, not permission to deploy staging or release publicly; do not connect an automatic production deployment during local development. Inngest will invoke short, checkpointed worker steps through the deployed Next.js route. Keep each step within the host's timeout and use database idempotency for retries. Host the application server region close to Postgres and deliver static assets through the CDN. Add regional read replicas or a separate container worker only when measured latency, throughput, or function limits justify them. Kubernetes pods are not part of the initial architecture.

The first staging push should follow local validation of migrations from scratch, RLS tests, TypeScript, backend contract tests, and a real two-provider report with bounded cost. Apply a compatible staging schema migration before deploying application code that requires it; avoid assuming Vercel's automatic Git deployment waits for a separate migration job. At public release, perform a separate security, billing, backup/restore, and load review; then decide whether the hardened staging environment can be promoted or customer data should move to a fresh production project. We are not provisioning that second environment now. Never put provider keys or a Supabase privileged key in the browser.

Keep infrastructure replaceable at clear boundaries: SQL migrations and repository modules for Postgres, a storage adapter for raw evidence, pure measurement connectors and scoring code outside route handlers, an orchestration adapter around Inngest, a telemetry adapter around Langfuse, and a billing adapter around Paddle. These seams let us move a worker from Vercel to a container or change observability vendors without rewriting the measurement contract. Moving away from Supabase Auth/RLS/Storage would still require deliberate migration work; portability is a design constraint, not a claim of zero-cost switching. Paddle remains the billing provider; UPI is available for India/INR checkouts, but recurring-item checkouts must stay below ₹15,000 and subscription changes have mandate rules.

## Universal measurement contract

The registry is capability-based. Each connector declares a stable target key, source class, supported markets/languages, citation support, location controls, estimated cost class, legal/contract status, health, and implementation version. `eligible(study, target)` rejects unsupported combinations before charging or dispatching work. A target can have multiple connectors, but changing the connector or collection method is explicit and recorded; a fallback must never silently enter a comparable trend.

The small connector interface should do three things: report capabilities, collect one observation for a frozen question and scope, and normalize provider-specific errors. It should not score a brand, decide entitlements, mutate run state, or format dashboard data. The domain observation envelope records target, connector/source class, provider model and tool versions, study and question version, locale and market, time, text reference, citation references, usage/cost, provider request ID, and completion status. Raw responses stay private; normalized facts are schema-validated before persistence.

Customer selection is a list of target keys saved on the organization-owned study, with an optional one-run override for an exploratory run. This keeps a team's scheduled trend comparable even when a different member starts a report. “All” resolves to a fixed list of eligible targets when the run starts, and that resolved list is stored with the run; requested but ineligible targets remain visible as `unavailable`. A failed target gets `failed` or `partial`. Neither is scored as zero. Never substitute an analysis model for a measurement target merely because both are named OpenAI or Claude.

## Pipeline and data lifecycle

1. **Discover and confirm:** Brand name and optional website produce candidate identity, market, language, competitors, and buyer-intent categories. Ambiguous identity pauses for customer confirmation. URL fetching must block private-network destinations and recheck redirects.
2. **Freeze a study version:** Save confirmed scope, target set, question-set version, comparison brands, and methodology version. Generate a stable, localized sample of buyer questions; use a separate exploratory question set for Rapid Runs. Review question quality before treating it as a benchmark.
3. **Create a run transactionally:** Authorize the organization, check entitlements and the run's configured ceilings, reserve its report credit once, insert run and target tasks, and add an outbox event. Use a client idempotency key to prevent duplicate run requests.
4. **Fan out observations:** Enforce request-count, search-use, output-token, and concurrency limits locally; if the gateway passes cost and citation validation, send each attempt with its opaque run and organization IDs to its spend-limit buckets. Execute bounded tasks by `(run, target, question, repetition)` with per-provider and per-tenant concurrency limits. Honor provider retry hints; retry transient errors with jitter and deadlines. Do not retry invalid credentials, policy denials, or exhausted budgets indefinitely.
5. **Preserve and normalize:** Store the raw response privately, then extract brand/competitor mentions, recommendation strength, source citations, and answer position only where the evidence supports them. Link each derived fact to its observation and extraction version. Keep uncertain matches unclassified for review.
6. **Aggregate:** Calculate per-target metrics from successful observations with explicit denominators and missing-data counts. Publish an API-backed aggregate only when its predeclared coverage gate passes; reserve a consumer-calibrated claim for a separate current calibration gate. Version scoring formulas, weights, and thresholds. Rapid and quick runs never overwrite a scheduled baseline.
7. **Publish a snapshot:** Atomically write immutable report snapshots and update the study's latest-report pointer. The existing `getVisibilityReport()` boundary becomes a database-backed projection, so the current frontend can stay while backend work proceeds.

The run state machine should include `queued`, `discovering`, `running`, `classifying`, `aggregating`, and terminal `completed`, `partial`, `failed`, or `cancelled`. Each target task has its own status. Progress is derived from persisted work, not an animation timer. A reconciler detects orphaned and stalled runs and resumes or terminates them visibly.

## Comparability and scoring

Compare scheduled snapshots only when the brand, market, language, target set, question-set version, collection method, and scoring version are compatible. If any of those change, create a new study version or a new comparison series; retain the old results. Store the numerator and denominator behind every metric, plus sample size, missingness, and uncertainty. Keep per-target results first-class; an all-target headline must state which targets were included. Do not compute a precise aggregate from a partial target set as if nothing failed.

Start with explainable measures such as brand inclusion, recommendation share, competitor inclusion, and citation presence. Treat “average position” and cross-target score weights as experimental until validated against human-labeled examples. Run a small gold-set evaluation for entity matching, mention classification, citation extraction, and score stability before publishing a general visibility score. Calibration is a separate versioned dataset with matching market, language, intent, target, and time window; stale calibration cannot justify a consumer-experience claim.

## Persistence and isolation

Core records: organizations and membership projection; brands/products; immutable study versions and question sets; runs and per-target tasks; observations and citations; classification results; calibration records; metric snapshots; provider usage and cost snapshots; outbox events; and connector configuration. Use stable internal IDs and organization IDs throughout. Persist provider request ID, optional gateway request ID, Langfuse trace ID, model, usage, estimated cost, and reconciliation status for each attempt, without copying every external log or maintaining a model-price table. Large raw provider responses belong in private object storage, with only an access-controlled reference and checksum in Postgres. Define retention and deletion before launch.

Clerk remains the identity source. Supabase accepts Clerk session tokens for user-scoped reads; every exposed table needs organization-aware RLS. Backend workers use a narrowly isolated privileged repository and recheck the run's organization. Never expose provider keys, service-role credentials, raw observations, or customer research text to browser clients or product analytics. Credential and region policy must be checked before dispatch, including whether a provider's chosen tool can process customer data in the required geography.

## Global operation and economics

Store timestamps in UTC, customer time zones separately, languages as BCP 47 tags, and market/geography explicitly. Schedule by the customer's time zone but spread jobs across a window to avoid synchronized spikes. Provider capabilities and terms are region-specific; a report shows scope and unavailable targets instead of inventing a substitute.

For sizing, 5,000 active studies × 20 questions × 2 targets × one weekly run is 200,000 provider observations per week before repetitions, retries, or calibration. At three repetitions it is 600,000. Average requests per second are modest, but synchronized schedules, provider quotas, web-search charges, and token use dominate capacity and cost. Track estimated model cost and provider-billed cost per organization. Set organization quotas, provider concurrency pools, account spend caps, and a kill switch for each connector. Do not cache one customer's response as another customer's measurement; repeated questions are observations of time-dependent systems.

### Cost controls from the first live request

Use a versioned budget policy stored with each run, not a dashboard-only estimate. A provisional development policy is **$5 per 20-question, two-target Rapid Run**, **$10 per scheduled-run pilot**, **$25 per project day**, and **$100 per project month**. These are internal safety targets, not customer prices or validated unit economics; the dollar targets become dispatch guards only after the gateway cost check passes. Change them after a sample of real runs, preserving the policy version and measured costs for earlier runs. The policy stores dollar targets and maximum requests, searches, and output tokens; it does **not** store a manually maintained model-price catalog.

Total cost includes search calls, input/output tokens, analysis-model calls, retries, and any provider-specific fees. Langfuse infers model/token cost from provider-reported usage and its maintained price catalog; a gateway can provide separate near-real-time estimates for dispatch limits. Neither estimate is assumed to include every web-search/tool fee. Provider billing APIs are the source of truth for billed totals. Record provider-reported usage and request IDs for every attempt, including failed attempts where billable usage is reported. Pull OpenAI and Anthropic billed costs daily and compare them with estimates at the provider/project/day level; billing APIs need not attribute exact charges to individual runs. Alert on unknown-model pricing, missing cost, or material drift rather than treating missing cost as zero. Historical estimated costs remain snapshots; reconciliation adds billed aggregate totals without rewriting run history.

At run creation, reject plans that exceed fixed work limits. If the gateway passes validation, configure spend rules split by opaque `run_id`, plus shared project daily/monthly limits; pass `run_type` so Rapid and scheduled runs can have different targets. Cap output tokens and search uses where supported, allow only one in-flight provider request per run during initial development, and stop dispatch on a gateway budget `429` or a local work limit. Mark the run `budget_exhausted` or partial with a clear reason. Gateway spend limits are eventually consistent and costs are posted after requests finish, so they are **dispatch guards**, not invoice-exact hard ceilings. Keep provider-account hard spend limits, where available, as an independent backstop. Before depending on the gateway dollar cap, test that it counts the actual model, web-search fees, analysis calls, and retries used by our pipeline; otherwise retain the fixed work limits and add a second verified cost control. Until that validation passes, per-run dollar amounts are planning targets rather than enforced limits.

### Monitoring and alerts for a small team

Use hosted Langfuse as the primary LLM observability tool from the first live connector; its JS/TS SDK fits the existing backend. Create one trace per run with child observations for each provider attempt and later analysis call. Attach opaque run/organization IDs, target, model, duration, status, provider request ID, and provider-reported usage. Omit prompts, answers, brand details, and credentials from Langfuse traces; keep raw evidence in our private storage. Track queue age, run completion time, provider failure and throttle rates, estimated model cost per completed report, partial-run rate, classification disagreement, calibration drift, and tenant-isolation violations. Correlate Langfuse trace IDs with workflow, database, gateway, provider, and error IDs. Test provider failures and limits with contract fixtures before live credentials are introduced.

Start with a small actionable alert set: notify the maintainers when estimated spend reaches 80% of a run or project ceiling, when a ceiling blocks dispatch, when a run stalls beyond its phase deadline, when three consecutive calls fail for one connector, or when estimated and billed provider cost differs by more than 10% after reconciliation. Langfuse can handle model-cost/error alerts within its plan limits; Inngest failure events handle stalled or failed workflows, and Sentry captures scrubbed application errors. Group repeated failures by connector and environment; send one incident update until recovery rather than one message per failed question. A simple internal operations page should show active runs, partial/failed reasons, provider health, and spend today/month. This belongs in the development build, not a post-launch phase.

### Langfuse and gateway decision

Adopt **Langfuse Cloud as the first LLM tracing and cost-visibility layer**. Its hosted free tier and JS/TS SDK avoid a Python runtime or self-hosted telemetry stack, and its default model prices are audited against provider sources. It is an asynchronous observability system: alerts and inferred prices cannot synchronously stop a call before it is billed. Keep our database as the source of truth for run state and provider evidence, and keep provider billing APIs as the source of truth for actual spend. The free tier's 30-day data access and two-alert limit are acceptable for a development pilot; our own report snapshots retain the history the product needs.

Keep **Cloudflare AI Gateway as a separate managed spend-guard candidate**, while retaining provider-native OpenAI and Anthropic measurement connectors. It proxies their native web-search endpoints and offers request-time spend limits. Use provider keys rather than Unified Billing for the initial pilot. Keep explicit model selection and provider-specific citation parsing inside each connector; the gateway does not define a universal observation format. Disable caching, automatic fallback, and prompt/response payload logging for measurement calls. Avoid duplicating detailed LLM traces in both tools; gateway logging, if enabled, stays metadata-only.

The gateway choice has a validation gate: run the same small contract suite through direct and proxied calls, require equivalent citation/tool metadata and explicit model routing, and compare gateway cost estimates with actual provider charges, including web-search tool fees. Cloudflare documents its cost metric as token-based and best-effort; tool-fee coverage is not established by its docs. If this test fails, use direct provider transport for that connector, keep local work limits plus provider account caps, and label Langfuse's per-run number as a model-cost estimate rather than a complete bill. LiteLLM's Python proxy offers budgets and an automatically fetched cost map, but adds a service and database to operate, and budget enforcement can fail open without its database. It is not needed for the first development slice.

## Delivery sequence

1. **Measurement contract and local harness:** Define the target/connector/observation types, capability registry, frozen study plan, and fake connectors. Prove one-target, selected-targets, all-targets, partial failure, and unsupported-region behavior in tests.
2. **Durable core and safety controls:** Add tenant-scoped schema, RLS, run/task state machine, outbox, fixed work limits, worker, retry limits, cancellation, recovery tests, and the first operations alerts.
3. **Real API connectors and observability:** Add OpenAI and Anthropic web-search-capable adapters one at a time, instrumenting each run and attempt in Langfuse without raw content. Record provenance, citations, usage, and actual API/model/tool versions. Run a small direct-versus-gateway contract test and a controlled internal brand study; compare Langfuse and gateway estimates with billed costs before relying on gateway dollar limits.
4. **Evidence and metrics:** Add normalization, entity matching, gold-set evaluation, versioned scoring, quality gates, and immutable snapshots. Validate that two identical studies can be compared honestly.
5. **Customer end-to-end slice:** Connect Clerk, onboarding, live run progress, and the existing dashboard query boundary. One customer can run one real report and return to it later.
6. **Operational hardening:** Add scheduled studies, backfills, privacy/deletion, load tests, and improved cost forecasts. Add billing and owner-data integrations after the measurement path is reliable.

Each milestone should run independently in a development environment and have an observable success criterion. Keep the first live integration milestone to API-backed OpenAI and Anthropic targets; add Google AI Overviews answer-level measurement only when an approved source and a separate contract test exist.

## Changes needed to the existing plan

The older customer-journey plan remains useful for Clerk, billing, and onboarding, but its measurement Tasks 6–7 need replacement before implementation. In particular, a fixed `Surface` union, one generic `observe(request)`, and a single `source_kind` on the run are too coarse for multiple selected targets, per-observation provenance, partial runs, and method-versioned comparisons. The existing plan also schedules billing before the first real measurement loop. The current frontend's ChatGPT/Claude labels and calibrated-score copy must be aligned with actual evidence before real reports appear. Execute the backend sequence above first; write a task-level implementation plan after this design is approved.

## Decisions to confirm

- Whether customer selection means measurement targets only, or also which model performs internal analysis. The recommendation is separate controls, with only measurement targets customer-selectable in the first release.
- Whether an API-backed estimate can be customer-facing before a consumer-surface calibration study. The recommendation is yes, with an explicit API-backed label and no claim of exact ChatGPT/Claude consumer output.
- Initial target scope: OpenAI and Anthropic API-backed search first; Google AI Overviews answer-level data gated on an approved source. Search Console owner data is a later, separate connection.

## Current documentation checked

- [OpenAI web search API](https://developers.openai.com/api/docs/guides/tools-web-search) documents Responses API web search and citation annotations.
- [Anthropic web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) documents API web search and citations.
- [Google Search Console generative AI reporting](https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports) documents owner-site reporting; its [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) is a different interface and should be validated separately before a feature depends on the new report.
- [Clerk/Supabase integration](https://clerk.com/docs/guides/development/integrations/databases/supabase) documents native third-party authentication and the need for application-specific RLS.
- [Supabase migrations](https://supabase.com/docs/guides/deployment/database-migrations) and [environment management](https://supabase.com/docs/guides/deployment/managing-environments) document local schema history and staged database deployment.
- [Inngest deployment on Vercel](https://www.inngest.com/docs/durable-execution/deploying-functions/platforms/vercel) documents serving jobs from a Next.js route; [Inngest deployment modes](https://www.inngest.com/docs/durable-execution/deploying-functions) document the later container-worker option.
- [Paddle UPI support](https://developer.paddle.com/concepts/payment-methods/upi/) documents India/INR availability, subscription mandates, and payment limits.
- [Inngest concurrency](https://www.inngest.com/docs/functions/concurrency), [retries](https://www.inngest.com/docs/durable-execution/guides-and-advanced/error-handling/retries), and [idempotency](https://www.inngest.com/docs/durable-execution/guides-and-advanced/idempotency) document worker controls and the limits of event-level deduplication.
- [OpenAI rate limits](https://developers.openai.com/api/docs/guides/rate-limits), [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data), and [Anthropic API retention](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention) inform dispatch, budget, and region policies.
- [OpenAI pricing](https://developers.openai.com/api/docs/pricing) and [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing) list web-search and token charges used for the initial budget estimate.
- [Cloudflare AI Gateway web search](https://developers.cloudflare.com/ai-gateway/usage/web-search/), [spend limits](https://developers.cloudflare.com/ai-gateway/features/spend-limits/), [cost limitations](https://developers.cloudflare.com/ai-gateway/observability/costs/), [logging controls](https://developers.cloudflare.com/ai-gateway/observability/logging/), and [pricing](https://developers.cloudflare.com/ai-gateway/reference/pricing/) inform the gateway pilot.
- [Langfuse cost tracking](https://langfuse.com/docs/observability/features/token-and-cost-tracking), [SDKs](https://langfuse.com/docs/observability/sdk/overview), [alerts](https://langfuse.com/docs/observability/features/alerts), and [pricing](https://langfuse.com/pricing) document the hosted observability choice and its development-plan limits. [LiteLLM's cost map](https://docs.litellm.ai/docs/proxy/model_cost_map) and [budget documentation](https://docs.litellm.ai/docs/proxy/users) document the self-hosted alternative and its database dependency.
- [OpenAI organization costs API](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) and [Anthropic Usage and Cost API](https://platform.claude.com/docs/en/manage-claude/usage-cost-api) enable automated reconciliation against billed totals.
- [Inngest failure events](https://www.inngest.com/docs/reference/system-events/inngest-function-failed) and [run metrics](https://www.inngest.com/docs/platform-and-operations/metrics) support the initial alert design.
