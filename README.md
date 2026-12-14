# AI Visibility

An early-stage, work-in-progress app for measuring how a brand shows up in AI assistants' answers.

You give it a brand, its competitors and a set of buyer-style questions. It asks those questions across several AI surfaces, stores the raw answers, and works out whether the brand was mentioned, recommended or cited, who it was compared with, and which pages the assistants leaned on. A Next.js dashboard shows the results.

This repository is the engineering behind an early-stage AI visibility project. It is not a hosted product and nothing here is deployed.

## What is in the repo

- **Measurement pipeline** (`src/server/measurement`). A planner turns a study (brand, competitors, questions, cities, surfaces) into tasks. A worker claims tasks from Postgres with leases, calls a connector, and settles the result. Connectors exist for the OpenAI and Anthropic web-search APIs and, behind feature flags, for Bright Data's Google AI Overviews and ChatGPT collection.
- **Analysis** (`src/server/measurement/analysis`). Entity matching with aliases, citation normalisation, answer-sentence and verdict parsing, an LLM-assisted recommendation labeller, per-city and per-intent scoring, and report snapshots with baseline comparison.
- **Database** (`supabase/migrations`, `supabase/tests`). Tenant-scoped schema with row-level security, durable run creation (idempotent), worker leases and recovery, quotas and alerts, provider price tables, tracking schedules and answer labels.
- **Dashboard** (`src/app`, `src/components`, `src/features/reporting`). Overview, sources, diagnosis, products, outcomes and settings pages built with Next.js, shadcn/ui and Recharts. Without a database it can show a built-in sample report.
- **Accounts and billing scaffolding.** Sign-up and sign-in (Supabase Auth, or a local password table for development) and a Paddle checkout flow. The plan prices in the code are placeholders.
- **Telemetry.** Optional Langfuse tracing of connector calls.

## Status and limits

- Early stage. The unit and component tests pass, but I have not run the live provider connectors in this public copy, and they cost money per call.
- Answers from official model APIs are not the same as what a person sees in the ChatGPT or Claude apps. The design notes treat API-backed numbers as estimates.
- The SQL tests and the integration tests under `tests/integration` need a local Supabase Postgres. They were not run when this repository was prepared.
- The Playwright end-to-end tests were also not run for this copy.
- Real customer data, pilot studies, pricing and go-to-market material were left out of this repository on purpose. The sample report and test fixtures use made-up data and placeholder brand names.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui and Radix, Recharts, Postgres via Supabase (SQL migrations, RLS), `pg`, Vitest and Testing Library, Playwright, Langfuse, Paddle.

## Run it locally

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env
APP_SAMPLE_REPORT=true npm run dev
```

Open <http://localhost:3000/overview> to see the dashboard with the sample report.

To run the real flow you also need a local Postgres with the migrations applied (for example `supabase start` with the Supabase CLI), then set `DATABASE_URL` in `.env` and start the worker with `npm run worker`. A provider connector stays off until both its API key and model name are set. `APP_FAKE_CONNECTORS=true` adds a fake target that makes no network calls, which is the safe way to try the pipeline.

## Tests and checks

```bash
npm test -- --run     # unit and component tests
npm run typecheck
npm run lint
npm run build
npm run test:e2e      # Playwright, needs a browser install
```

## Documentation

- [Measurement backend design](docs/architecture/measurement-backend-design.md)
- [Tenant schema](docs/architecture/tenant-schema.md)
- [Run creation contract](docs/architecture/run-creation-contract.md)
- [Study version contract](docs/architecture/study-version-contract.md)
- [Worker recovery contract](docs/architecture/worker-recovery-contract.md)

These were written as working notes during development, so some of them describe plans rather than what is built. The code is the source of truth.

## License

MIT. See [LICENSE](LICENSE).
