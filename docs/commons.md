# Shared answers prototype

A local page where a person can copy a featured question, paste an assistant answer, confirm the brands, and see how that answer compares with other shared answers. This is a prototype. The `/map` page shows one dot per city for the same-wording example question by default.

Collection is manual paste only. There is no browser extension.

## Run it

Postgres on localhost, then:

```bash
npm run commons
```

That sets `APP_COMMONS=true` and uses `DATABASE_URL`, or `postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger` when the variable is empty. Commons pages stay off unless `APP_COMMONS=true`. A non-local database is refused unless `COMMONS_ALLOW_REMOTE_DB=true`. No Supabase account. No API key. Open [http://127.0.0.1:3000/today](http://127.0.0.1:3000/today).

Example data is labelled on the page, on every card and in every export. A real question starts with no answers. A submission on an example question stays example data.

## Assistants

The picker, the server and the example data accept ChatGPT, Claude and Gemini only. The page uses the names, not company logos.

## Question types

`data/commons/questions.json` records `kind`:

- `same-wording`: the text is identical in every city. Only this kind may be described as differing by city.
- `city-named`: the text contains `{city}`. Different answers are expected. Results stay inside one city. They are not compared with a country or worldwide pick.

The shared function is `summarizeResults` in `src/server/commons/compare.ts`.

## Sample size and comparison group

One function, `sampleBand`, is used everywhere:

- under 10 accepted answers: not enough yet
- 10 to 29: counts only
- 30 or more: percentages

A group is large enough to compare against when it has at least 10 answers, because that is the first point at which a split can be shown. For a same-wording question the comparison uses the city, then the country, then all cities. The person's own answer is never in the group. The page says "others", the headline uses all three assistants, and each assistant split uses the same sample limits on its own count.

For a city-named question the comparison stays in the city. If the city has fewer than 10 answers, the page shows progress toward 10.

Agreement, for a city-named question, is the share of accepted answers in that city whose top pick is the city's most common top pick. Answers with no top pick stay in the denominator.

## Consent notice

The notice version is `commons-notice-v2`. The review step shows four short lines, with the rest under Full details. The person must tick the notice box and a separate 18-or-older box. The server checks both. The stored value is the notice version, not an age or a date of birth.

The exact notice is in `src/server/commons/notice.ts`.

## What is stored, shown and downloaded

Stored: question, full answer text, assistant, city, country, calendar day, labels, signed-in answer, notice version, moderation status and reason, and a hash of the delete code. Volunteer model name is stored as unknown. API rows can store a model name later. No API calls are made in this prototype.

Shown publicly: question, assistant, city, country, day, and recommended names. The full answer text is not shown.

The public dataset download has exactly these fields: question id and version, our question text, question type, assistant, recommended brands, top pick, country, city, day, evidence type, label source and version, and the signed-in answer. It has no row id, share card id, submission time or consent details. Rows are sorted by a hash of the exported fields so the order is not submission order.

A city is left out when that question, assistant and city have fewer than 10 accepted answers. If the country also has fewer than 10, the country is left out too. For a city-named question, a hidden city is replaced with `{city}` in the question text.

Known limit: published page counts plus a download with hidden cities can still narrow a hidden city by subtraction. The download itself does not publish those counts. A future city-specific brand list could also leak a hidden city; the current brand lists are per question, not per city.

Only reviewed brand names are published. Unreviewed free-text names stay out of the public file and the card. They are counted as Other names. Other names can never be the winning pick, and two unlisted names are not treated as a match until the name is approved. Approval updates earlier stored rows and later totals.

A pick uses “Only” below 40%, “About half” from 40% to 60%, and “Most” above 60%. Those cutoffs live in `HALF_LOW` and `HALF_HIGH`, and they apply only when there are 30 or more others. With 10 to 29 others the page, card, alt text and share title use the count only, such as “4 of 17”. Zero agreement says none of the others got the same top pick. No clear top pick and recommended none each compare with others who had that same outcome. After sharing, the page asks for a one-tap guess before it reveals the result. The guess stays in the browser and is never sent or stored. The guess is skipped when there are fewer than 30 other answers, when there is no top pick, or when the name is still awaiting review. Duplicate checks use an answer hash, so submission does not load other people's private answer text.

The share card is a stack. Each block is drawn to its real share of the others. The person's pick is the orange block, labelled “my pick”, or “my result” for no clear top pick and recommended none. When nobody else matched, the others' blocks stay to scale and a thin orange outline holds the person's brand and 0, with a gap so it is not read as part of the split. Reviewed leftovers are grouped as Everything else. Other names, No top pick and Didn't recommend any stay separate.

Example, volunteer and API files are separate. Dataset terms are not decided yet. The code stays MIT. The city list keeps the GeoNames attribution.

These are AI-generated answers shared by volunteers. They are unverified. AnswerLedger is not affiliated with OpenAI, Anthropic or Google. A coordinated group could still skew results.

## Volunteer and API rows

Volunteer and API answers stay in separate tables. Both store the same question id and version, question type, assistant, country, city, day, normalised brand ids, label version and headline rule (`top-pick-v1`), so the same question can be compared later without conversion. Differences between volunteer paste and API answers include ordinary run-to-run variation, so any comparison needs repeated answers on both sides. This prototype does not build that comparison page and makes no API calls.

## Delete

After submitting, the page shows a random delete code once. Only a hash is stored. Entering the code at `/commons/delete` removes the answer text and its labels. Copies already downloaded cannot be recalled.

## Rate limit

The server keeps an HMAC of the IP in process memory, with a key that rotates each UTC day. The handle is never written down and never joined to an answer. Several server instances would each keep their own memory, so the limit would not be shared.

## Review

Held answers are not counted or exported. Local review is off unless `APP_COMMONS_REVIEW=true`:

```bash
APP_COMMONS_REVIEW=true npm run commons:review
```

The `/commons/review` page uses the same flag.

## Relabel

```bash
npm run commons:relabel -- --evidence volunteer --spend-cap 2 --dry-run
```

A paid run prints the estimate and needs `--yes` or a terminal confirmation, plus a spend cap. Submitter labels stay in place. Later labelling may send the stored answer to an AI provider. Tests use a fake `fetch`.

## Add a question, city list or brand

Questions, known brands and the city list are versioned files:

- `data/commons/questions.json`
- `data/commons/brands.json`
- `data/commons/cities.json`

Add a question by pull request: give it an id, version, `kind`, `example` flag, text, need and fit hints. Add its known brands under the same id in `brands.json`. Bump the file `version` when the meaning of a field changes.

The city list comes from GeoNames. Attribution and the rebuild command are in `data/commons/ATTRIBUTION.md`. The map land outline is Natural Earth 1:110m Land, also credited there.

The map counts accepted answers only, grouped by city. Under 10 answers a city is a hollow grey dot with the count and no pick. From 10 to 29 the leading pick is named with counts. At 30 or more the leading pick uses percentages. A tie, No top pick and Didn't recommend any use a neutral colour. City-named questions show each city's own top pick and agreement, do not colour dots by brand, and do not rank cities. Full answer text, held answers, unreviewed names and delete codes stay off the map page and `/api/commons/map`.
