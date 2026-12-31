# Contributing

Thanks for helping measure whether an assistant recommends a brand, city by city. The project name lives in `src/project.ts`.

## Setup

Node.js 22 (20 or newer also works for the app). Docker, if you want the one-command demo.

```bash
npm ci
cp .env.example .env
npm test -- --run
npm run typecheck
npm run lint
```

The quickstart uses local Postgres from Docker and does not need a Supabase account:

```bash
docker compose up
```

That default is a dry run. It makes no provider calls. A paid run is in the README and always prints a cost estimate first. After the run, open `http://127.0.0.1:3000/quickstart`. That page is local only.

The Next.js dashboard is `npm run dev -- --hostname 127.0.0.1`. Its full schema is `supabase/migrations`. Applying that schema needs the roles `anon`, `authenticated` and `service_role`, which a Supabase local stack creates. The quickstart tables are separate and are created by `docker compose` and by the CLI.

## Tests

```bash
npm test -- --run
```

Unit and component tests use fake `fetch`. Do not call a paid API from a test or from CI. A connector test passes `fetchImpl`. If a test would need a real key, it is the wrong test.

SQL tests under `supabase/tests` and `tests/integration` need a database. They are not part of the default `npm test` run.

## Adding a shared-answer question

Questions, known brands and the city list live in `data/commons/`. See [`docs/commons.md`](docs/commons.md). Use fictional brands in example questions.

## Adding a collector

1. Implement `MeasurementConnector` in `src/server/measurement/connectors/`. Set `locationSupport` to `none`, `country`, or `city` — the finest place the vendor accepts as a parameter. A city named in the question is not vendor geo-targeting.
2. Build the request in a pure function and test it with a fake `fetch`. Assert the URL, the location field, and that the fake was the only network path.
3. Register it in `COLLECTOR_CATALOG` (`src/server/measurement/quickstart/run.ts`) and, if the worker should offer it, in `TARGET_REGISTRY`. Paid add-ons stay off until their env flag and token are set.
4. Add a price row or a documented per-call ceiling in `src/server/measurement/pricing.ts` so the spend cap cannot under-count.
5. Describe it in the README, including what you have not verified live.

## Adding a judge eval

The label rules are `docs/codebook.md`. The prompt and schema are `JUDGE_SYSTEM` and `JUDGE_SCHEMA` in `src/server/measurement/analysis/recommendation-judge.ts`.

1. Change the codebook first.
2. Change the prompt and schema to match.
3. Bump `LABELS_VERSION`.
4. Add a fixture in `tests/unit/recommendation-judge.test.ts` that uses fictional brands. A quote that is not in the answer must become `unclear`.
5. Export a labelling sheet and compute kappa with `npm run agree`. Do not commit human labels that identify a real customer.

## Secrets

Do not commit API keys, tokens, `.env`, or customer studies. The sample study in `examples/sunscreens-india.json` uses fictional brands.
