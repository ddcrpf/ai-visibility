# AnswerLedger

The auditable record of which brands AI answers recommend.

An open standard for measuring whether AI **recommends** a brand, not just mentions it, city by city, with a public codebook and a built-in check of the judge against human labels. No human-labelled sample has been published yet. Every paid run prints a cost estimate and uses a spend cap. The display name and tagline live in [`src/project.ts`](src/project.ts). The GitHub repository is still [github.com/ddcrpf/ai-visibility](https://github.com/ddcrpf/ai-visibility).

A mention is not a recommendation. "The market includes Northstar" is a name. "For oily skin, get Northstar" is a recommendation. "Northstar if you also want a tint" does not fit a buyer who never asked for a tint. Paid placements are not counted as recommended. The rules are in [`docs/codebook.md`](docs/codebook.md).

## Quickstart

Docker, and nothing else, for a dry run. No Supabase account. No API key. No spend.

No collector or judge in this repository has been run against a live provider. The dry run uses a canned answer. Tests use fixtures or a fake `fetch`.

```bash
docker compose up
```

Postgres comes up locally. The `answerledger` service runs the sunscreen demo in India (Mumbai and Delhi, fictional brands) and exits. The `dashboard` service stays up. The log shows the worst-case cost, then `Dry run: no API calls`, then a label per city, then `Open the local results page: http://127.0.0.1:3000/quickstart`. That page is local only. It shows the run summary, named and recommended counts by city and collector, each answer with its labels, failures and cost. A dry run is labelled as a dry run. Counts stay counts.

![Dry run of the sunscreen demo](docs/assets/quickstart.gif)

Docker only: `docker compose up` starts Postgres, runs the dry run, and leaves the results page at `http://127.0.0.1:3000/quickstart`.

Host route, after `npm ci`. Start only Postgres, then run the quickstart and the app on the host:

```bash
docker compose up postgres
export DATABASE_URL=postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger
export APP_LOCAL_QUICKSTART=true
npm run quickstart -- --dry-run
npm run dev -- --hostname 127.0.0.1
```

Then open `http://127.0.0.1:3000/quickstart`. `npx tsx scripts/quickstart.ts --help` lists the other flags.

The results page checks the request Host header. That check is not a login. Bind the host route to `127.0.0.1`, and never set `APP_LOCAL_QUICKSTART` on a server other people can reach.

### A paid run

Set a cap first. The run prints the estimate and does not call a provider until you confirm.

```bash
export OPENAI_API_KEY=sk-...
export SPEND_CAP_USD=2
npm run quickstart -- --spend-cap 2
# non-interactive, after you have read an estimate:
QUICKSTART_DRY_RUN=false QUICKSTART_CONFIRM=yes SPEND_CAP_USD=2 OPENAI_API_KEY=sk-... docker compose up --build
```

`--yes` or `QUICKSTART_CONFIRM=yes` is the confirmation. Without it, a terminal prompts `Run these paid calls? [y/N]`. Without a terminal and without confirmation, the process exits and calls nothing.

`SPEND_CAP_USD` / `--spend-cap` is a spend cap in USD. A paid call starts only if spend so far plus that call's reserved worst case fits under the cap. A call whose reserve lands exactly on the cap is allowed. For a priced model, the collector reserve covers 32,000 input tokens, 8,000 output tokens, and 5 search calls. A model with no price row uses a $0.50 ceiling. The judge reserve covers 20,000 input tokens and 4,000 output tokens. After the call, the run records the measured cost, or the reserve when a token count is missing. If one call bills more than its reserve, for example more than 32,000 input tokens, the total can end over the cap by that difference, and the run then stops before the next call. A search count or output length above the reserved limits fails that task after the cost is recorded. Apify is priced per result; see below.

The demo config is [`examples/sunscreens-india.json`](examples/sunscreens-india.json). Brands in it are fictional.

The measurement dashboard is `npm run dev`. Its headline is the need-weighted recommended score for each assistant that was measured, with named shown beside it. The judge is off unless `APP_JUDGE_ENABLED=true` and `ANTHROPIC_API_KEY` are set; that makes paid calls. With no labels the dashboard says recommended is not measured yet. The judge has not been checked against human labels. `APP_SAMPLE_REPORT=true` shows a sample report and says it is a sample. The dashboard's full schema is the SQL in `supabase/migrations`. Applying that schema needs the roles `anon`, `authenticated` and `service_role`. Quickstart results use a separate local page and do not need that schema.

Repeats spread over three days, question shuffling, city variants beyond naming the city in the question, and fix tickets that reopen on regression are not in this repository.

The shared-answers prototype is `npm run commons` after local Postgres is up. See [`docs/commons.md`](docs/commons.md).

## What a run stores

One row per question, collector, and city:

| Field | Meaning |
|---|---|
| Named | The brand is in the answer's own words, not only in a source list |
| Recommended | The answer offers it as a choice for this buyer |
| Condition | `fits`, `extra-condition`, `contradicted`, or `unclear` |
| Top pick | The answer explicitly prefers it. First mention is not a top pick |
| Paid | Sponsored or an ad. Never counted as recommended in the headline |

`unclear` leaves the rate. It is not counted as "no".

## Collectors

No collector or judge in this repository has been run against a live provider. Tests use a fake `fetch`.

Each collector sets `locationSupport`: `city`, `country`, or `none`. That is the finest place the **vendor** accepts. A study can still have one row per city when the vendor is country-only: the city is written into the question, and the row stores that city. Consumer ChatGPT cannot be placed in a city by Apify or by Bright Data. City differences for ChatGPT come from naming the city in the prompt. The method is that sentence, not a hidden geo parameter.

| Collector | Default | Location the vendor accepts | Needs |
|---|---|---|---|
| OpenAI Responses API with web search | yes | city (`user_location`) | `OPENAI_API_KEY`, `APP_OPENAI_MODEL` |
| Anthropic Messages with web search | yes | city (`user_location`) | `ANTHROPIC_API_KEY`, `APP_ANTHROPIC_MODEL` |
| Gemini grounding with Google Search | yes | city (latitude/longitude) | `GEMINI_API_KEY`, `APP_GEMINI_MODEL` |
| Bright Data Google AI Overviews | add-on | city (`uule`) | `APP_ENABLE_GOOGLE_AIO`, token, zone |
| Bright Data ChatGPT dataset | add-on | country | `APP_ENABLE_CHATGPT_VENDOR`, token, dataset id |
| Apify Google AI Overviews | add-on | city | `APIFY_TOKEN` and `APP_ENABLE_APIFY` |
| Apify ChatGPT | add-on | country (`countryCode` only) | same |

Apify Google uses the REST endpoint `POST /v2/acts/{actorId}/run-sync-get-dataset-items` with `maxItems=1`. The default actor is `apify/google-search-scraper`: `locationUule` for the city, `countryCode` (`gl`), `languageCode` (`hl`), and `aiOverview.scrapeFullAiOverview`. Set `APIFY_GOOGLE_ACTOR=subimpact/google-serp-ai-overviews` to send a city name in `location` instead. `apify/google-ai-overviews-scraper` is rejected: its input has no location. Apify ChatGPT uses `apify/chatgpt-search-scraper` and sends `countryCode` only.

The Apify estimate uses a free-plan ceiling (one search page plus one captured AI Overview; ChatGPT uses the higher published add-on rate because the actor page only says "from $3 / 1,000"). Set `APIFY_GOOGLE_USD_PER_RESULT` or `APIFY_CHATGPT_USD_PER_RESULT` to that actor's plan rate. `APIFY_USD_PER_RESULT` can raise a rate and cannot lower it. The ceiling is what the cap checks before the call. Tests use a fake `fetch` and do not call Apify.

Gemini's city is a WGS84 point on `toolConfig.retrievalConfig.latLng`, plus a short system note. That request shape follows Google's grounding docs. Like the other collectors, it has not been run against a live provider in this repository.

Official API answers are not the same thing as the ChatGPT or Claude apps. Treat API numbers as estimates of those products.

## Judge

The judge is a separate model call with a fixed schema. It is not the answering model labelling its own reply. Rules: [`docs/codebook.md`](docs/codebook.md). Prompt and schema: `JUDGE_SYSTEM` and `JUDGE_SCHEMA`. A quote that is not in the answer becomes `unclear`.

The quickstart judges with the OpenAI key when that is the only key, so the demo does not need a second vendor. Set `ANTHROPIC_API_KEY` to use the Anthropic judge instead when OpenAI is absent. `--no-judge` skips labelling. A dry run applies the codebook locally to a canned answer and does not call a judge.

Human agreement:

```bash
npm run agree -- --from answers.jsonl --limit 20 --out labels.csv
# after the human_* columns are filled:
npm run agree -- --from labels.csv
```

That prints Cohen's kappa per label (named, recommended, condition, top pick, warning, paid).

## Architecture

```mermaid
flowchart LR
  study["Study: brands, questions, cities"] --> plan["Planner"]
  plan --> cap["Estimate and spend cap"]
  cap --> collectors["Collectors"]
  collectors --> openai["OpenAI web search"]
  collectors --> anthropic["Anthropic web search"]
  collectors --> gemini["Gemini grounding"]
  collectors --> apify["Apify, optional"]
  collectors --> bright["Bright Data, optional"]
  collectors --> rows["Rows: city, answer, citations"]
  rows --> judge["Codebook judge"]
  judge --> labels["Named, recommended, condition, top pick, paid"]
  labels --> human["Human labels and kappa"]
  rows --> pg["Local Postgres"]
```

## Demo recording

[`demo/quickstart.tape`](demo/quickstart.tape) is a [vhs](https://github.com/charmbracelet/vhs) tape of the dry run. [`demo/quickstart.cast`](demo/quickstart.cast) is an asciinema cast of `npm run quickstart -- --dry-run`, rendered with agg to [`docs/assets/quickstart.gif`](docs/assets/quickstart.gif). Neither recording uses an API key.

```bash
vhs demo/quickstart.tape
```

## How this compares

Checked on 23 December 2026 against each project's current README and the docs pages named in the cells. A cell says what those pages say. This table is the place those product names belong.

| | AnswerLedger (this repo) | [Elmo](https://github.com/elmohq/elmo) | [NiubiGEO](https://github.com/Albert-Weasker/niubigeo) | [Marmalade](https://github.com/AlexjComeau/marmalade) | [Profound](https://www.tryprofound.com/) |
|---|---|---|---|---|---|
| What the headline counts | Recommended, and only when the condition fits and it is not paid. Named, top pick, warning and paid are separate | [README](https://github.com/elmohq/elmo): visibility is the share of runs that mention the brand, confirmed by a judge model. Sentiment and position are separate | [README](https://github.com/Albert-Weasker/niubigeo): Mention, Recommendation and Top-Pick rates, reported separately | [README](https://github.com/AlexjComeau/marmalade) and [scoring](https://github.com/AlexjComeau/marmalade/blob/main/docs/scoring.md): Visibility is the share of answers that name you. Recommended is graded answers that put the brand first, divided by graded answers. The README says it shows which brands the engines recommend | [About Answer Engine Insights](https://docs.tryprofound.com/answer-engine-insights/about): Visibility is responses that include the brand, divided by responses that include at least one brand. [How metrics are calculated](https://docs.tryprofound.com/cookbook/metrics/how-metrics-are-calculated) averages that score across models with equal weight. Sentiment is separate. Those pages do not describe a recommendation score |
| City | City-level request where the vendor accepts one. ChatGPT collectors are country-only; the city is named in the question | [README](https://github.com/elmohq/elmo): each prompt can be asked from any of 55 countries. [Countries and languages](https://www.elmohq.com/docs/user-guide/countries-and-languages) describes country-level prompting and does not describe a city | The [README](https://github.com/Albert-Weasker/niubigeo) describes global real-device testing. [Methods](https://niubigeo.ai/learn/methods) mentions a target locale or market. Neither page describes a city | [README](https://github.com/AlexjComeau/marmalade) and [configuration](https://github.com/AlexjComeau/marmalade/blob/main/docs/configuration.md): a question can set its own country. Those pages do not describe a city | [Analytics Setup](https://docs.tryprofound.com/platform-config/analytics-setup) lets an admin add a region of type Country, State / Province, or City. The [glossary](https://docs.tryprofound.com/getting-started/glossary) defines a region as the country a prompt is scoped to. A [2025 product post](https://www.tryprofound.com/blog/introducing-regions) says that, for organisations that need it, they can support analysis at the state, province, or city level. The pages read do not say how a city prompt is sent to the engine |
| Who answers | Official APIs with web search by default. Consumer ChatGPT and Google AI Overviews are optional paid feeds | [README](https://github.com/elmohq/elmo): scrapes consumer apps and can call model APIs, with or without web search | [README](https://github.com/Albert-Weasker/niubigeo): v1.0 is a client connected to its cloud gateway. It says the client needs no local database and no OpenRouter or Ollama key | [README](https://github.com/AlexjComeau/marmalade): a coding agent, a Treg key for the apps, or your own router key. The report keeps those apart | The [glossary](https://docs.tryprofound.com/getting-started/glossary) says Profound sends prompts to answer engines and stores the responses. A [2025 product post](https://www.tryprofound.com/blog/introducing-regions) says answers are captured from the consumer apps. The current docs read do not say whether a tracked prompt uses the app or an API |
| Judge checked on human labels | The codebook is in the repo. `npm run agree` computes Cohen's kappa per label. No human-labelled sample has been published yet | [README](https://github.com/elmohq/elmo): a judge model confirms mentions. That README does not state agreement with human labels | The [README](https://github.com/Albert-Weasker/niubigeo) and [methods](https://niubigeo.ai/learn/methods) do not describe a check against human labels | [Judging](https://github.com/AlexjComeau/marmalade/blob/main/docs/judging.md): Jev's Recommended pick matched the label in 193 of 202 answers. The same page says the labels were written by an AI model and no person has reviewed them | The Profound docs pages read do not describe a published check of a judge against human labels |
| Spend | Estimate and confirmation before a paid run. A call starts only if spend so far plus that call's reserve fits under the cap. If one call bills more than its reserve, the total can end over the cap by that difference, and the run then stops | [Countries and languages](https://www.elmohq.com/docs/user-guide/countries-and-languages): adding a prompt shows an estimated provider cost. The README and that page do not describe a cap that stops a run | [README](https://github.com/Albert-Weasker/niubigeo): live commands use a paid-credits API key. The agent command takes `--max-credits` | [README](https://github.com/AlexjComeau/marmalade): `marmalade run` prints its price first and stops at `max_cost`. A call starts only if its estimate still fits under the cap. [Configuration](https://github.com/AlexjComeau/marmalade/blob/main/docs/configuration.md) says a scan can end a little over the cap | [Pricing](https://www.tryprofound.com/pricing): custom Enterprise plans. [Credits](https://docs.tryprofound.com/getting-started/credits) cover AI Marketer and Agent usage. The unit cost of a visibility run is not on those pages |
| Licence / host | MIT. Local Postgres. You run it | [README](https://github.com/elmohq/elmo): MIT. Self-host, or their cloud | [README](https://github.com/Albert-Weasker/niubigeo): Apache-2.0 client that connects to their cloud gateway. The self-hosted codebase is archived on `legacy/v0.3-selfhosted` | [README](https://github.com/AlexjComeau/marmalade): MIT. Runs on your machine. Answers stay in SQLite | Closed product. [Pricing](https://www.tryprofound.com/pricing) lists custom Enterprise plans |

NiubiGEO and Marmalade also report recommendation separately from mentions. This repository keeps condition fit and paid placement as their own labels. It sends a city-level request where the vendor API accepts one. It publishes the codebook and a command that measures judge agreement against human labels. No human-labelled sample has been published yet.

## Development

```bash
npm ci
npm test -- --run
npm run typecheck
npm run lint
```

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers a new collector and a new judge eval. [`ROADMAP.md`](ROADMAP.md) is the unfinished work. [`docs/good-first-issues.md`](docs/good-first-issues.md) lists ten small issues. [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) is the community standard.

Tests do not call paid APIs. CI runs lint, typecheck, the unit tests, and a Compose dry run of the local results page.

## License

MIT. See [LICENSE](LICENSE).
