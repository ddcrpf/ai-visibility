# AnswerLedger

The auditable record of which brands AI answers recommend.

The open standard for whether AI **recommends** a brand, not just mentions it, measured city by city, with a judge validated against human labels. Every paid run prints a cost estimate and stops at a spend cap. The display name and tagline live in [`src/project.ts`](src/project.ts). The GitHub repository is still [github.com/ddcrpf/ai-visibility](https://github.com/ddcrpf/ai-visibility).

A mention is not a recommendation. "The market includes Northstar" is a name. "For oily skin, get Northstar" is a recommendation. "Northstar if you also want a tint" does not fit a buyer who never asked for a tint. Paid placements are not counted as recommended. The rules are in [`docs/codebook.md`](docs/codebook.md).

## Quickstart

Docker, and nothing else, for a dry run. No Supabase account. No API key. No spend.

```bash
docker compose up
```

Postgres comes up locally. The `answerledger` service runs the sunscreen demo in India (Mumbai and Delhi, fictional brands) and exits. The log shows the worst-case cost, then `Dry run: no API calls`, then a label per city.

![Dry run of the sunscreen demo](docs/assets/quickstart.gif)

The same command on the host, after `npm ci`:

```bash
npm run quickstart -- --dry-run
npx tsx scripts/quickstart.ts --help
```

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

`SPEND_CAP_USD` / `--spend-cap` is a hard cap in USD. Before each paid call the runner checks spent plus the worst case of that call. If the next call would pass the cap, it stops and does not send it. API calls are priced from returned token counts when the model is in `src/server/measurement/pricing.ts`. An unknown model uses a per-call ceiling so a missing price cannot hide spend. Apify is priced per result before the run; see below.

The demo config is [`examples/sunscreens-india.json`](examples/sunscreens-india.json). Brands in it are fictional.

The Next.js dashboard is separate: `npm run dev` with `APP_SAMPLE_REPORT=true` shows a sample report. The dashboard's full schema is still the SQL in `supabase/migrations`.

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

The Apify estimate uses a free-plan ceiling (one search page plus one captured AI Overview; ChatGPT uses the higher published add-on rate because the actor page only says "from $3 / 1,000"). Set `APIFY_USD_PER_RESULT` to your plan's rate. The ceiling is what the cap checks **before** the run. Tests use a fake `fetch` and do not call Apify.

Gemini's city is a WGS84 point on `toolConfig.retrievalConfig.latLng`, plus a short system note. That request shape follows Google's grounding docs. It has not been verified with a live key in this repository.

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

Public descriptions only, checked against the project sites and READMEs in December 2026. "Unknown" means the public page we read does not say. This table is the place those product names belong.

| | AnswerLedger (this repo) | [Elmo](https://github.com/elmohq/elmo) | [NiubiGEO](https://github.com/Albert-Weasker/niubigeo) | [Marmalade](https://github.com/AlexjComeau/marmalade) | [Profound](https://www.tryprofound.com/) |
|---|---|---|---|---|---|
| What the headline counts | Recommended, and only when the condition fits and it is not paid. Named, top pick, warning and paid are separate | Visibility is the share of runs that mention the brand, confirmed by a judge model. Sentiment and position are separate. Whether "mention" is split from "fits the buyer's condition" is not the codebook used here | Public README: mentions, competitors, citations, original answers. Our reading of the public project: the answering model labels mention vs recommendation; no human-label validation is described | Visibility is the share of answers that name you. A grader called Jev also marks which brand is recommended. Human-label agreement is not described | Visibility is the share of responses that mention the brand, among responses that mention any brand. Sentiment is separate. A published human codebook is not described |
| City | First-class. Vendor city where the API allows it. ChatGPT is country-only; the city is named in the prompt | Countries (the public README says 55). City-level runs are not described | Not described in the public README. Our reading: no location handling | Not described in the public README we read | Regions (the site says 150+). City-level methodology is not stated on the pages we read |
| Who answers | Official APIs with web search by default. Consumer ChatGPT and Google AI Overviews are optional paid feeds | Mix of consumer-app capture and APIs, per their README | Provider APIs, self-hosted | Coding agent, a third-party key for the apps, or your own API. Those are kept apart | They describe front-end experiences of the assistants, not only API calls |
| Judge checked on human labels | The codebook is in the repo. `npm run agree` computes Cohen's kappa per label. A published human sample is still to come | A judge model confirms mentions. Agreement with human labels is not stated in the README we read | Not described | Not described | Not described |
| Spend | Estimate before a paid run, confirmation, hard cap | Unknown from the README we read | You bring your own model key. A request-count dry run is described for repeated sampling | They publish an example monthly API cost. A hard cap in this sense is not described | Commercial subscription. Unit cost of a run is not public |
| Licence / host | MIT. Local Postgres. You run it | MIT. Self-host or their cloud | Apache-2.0. Self-host. A separate commercial platform is described as not part of the open-source install | Open source, self-hosted, SQLite | Closed SaaS |

[Elmo](https://github.com/elmohq/elmo) and [Marmalade](https://github.com/AlexjComeau/marmalade) are the closest open-source neighbours: both keep the raw answer and both use a judge model. This repository's bet is the distinction between named, recommended, top pick, condition fit and paid, measured per city, with the judge's agreement against people written down.

## Development

```bash
npm ci
npm test -- --run
npm run typecheck
npm run lint
```

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers a new collector and a new judge eval. [`ROADMAP.md`](ROADMAP.md) is the unfinished work. [`docs/good-first-issues.md`](docs/good-first-issues.md) lists ten small issues. [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) is the community standard.

Tests do not call paid APIs. CI runs lint, typecheck, and the unit tests.

## License

MIT. See [LICENSE](LICENSE).
