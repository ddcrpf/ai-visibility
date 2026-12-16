# Good first issues

Each item is small enough to do without a live paid call. Acceptance criteria are the review checklist.

GitHub issue creation is not part of this file. Open an issue from one of these if you want to work on it.

1. **Perplexity collector stub with location declared**
   Add `perplexity` implementing `MeasurementConnector`, `locationSupport` set from the public API (country or city — cite the doc), fake `fetch` test, and a catalog entry that stays off without `PERPLEXITY_API_KEY`.
   Accept when: the test never calls the network, the README lists the location level, and an unset key leaves the target disabled.

2. **Gemini country fallback**
   When a Gemini task has no city, send a documented country point or omit `latLng` and say which in the README.
   Accept when: a unit test covers both the city and the no-city body, and the no-city path does not invent a city name.

3. **Price row for one more model**
   Add a row to `MODEL_PRICES` with the provider's public price URL and a test that `collectorWorstCaseUsd` is higher than a zero-token call.
   Accept when: an unknown model still uses `UNKNOWN_CALL_CEILING_USD`, and the new row's source URL is in the file.

4. **Quickstart result CSV**
   `npm run quickstart -- --dry-run` already prints a summary. Add `--out results.csv` with collector, city, question, recommended, condition.
   Accept when: a unit test reads the CSV back and the dry run still performs no fetch.

5. **Agree command on a fixture**
   Check in `examples/labels-sample.jsonl` with fictional answers and human labels, and a test that `npm run agree` prints a kappa for `recommended`.
   Accept when: the fixture has no real brand, and kappa matches a hand-computed value in the test.

6. **Highlight-marker judge test**
   An answer wrapped in `[Highlight start]` / `[Highlight end]` is judged on the text without those markers.
   Accept when: `stripHighlightMarkers` is covered and a quote of the inner text stays `recommended: yes`.

7. **Apify cost override**
   Document and test `APIFY_USD_PER_RESULT`: the estimate uses the override, and the default ceiling is used when it is unset.
   Accept when: the test does not call Apify, and the README says the default is a ceiling, not your invoice.

8. **City named in the ChatGPT prompt**
   A short doc section, plus a test, showing that `apify-chatgpt` stores `task.city` and does not send `location` or `locationUule`.
   Accept when: the test fails if a city field appears in the JSON body.

9. **Dashboard copy for an unconfigured collector**
   The onboarding form already shows "unavailable: not configured". Add the collector's location level next to the key.
   Accept when: a component test sees "city" or "country" and no competitor product name is used as a key.

10. **Dry-run demo cast**
    Refresh `demo/quickstart.cast` from `npm run quickstart -- --dry-run` and keep `demo/quickstart.tape` in sync.
    Accept when: the cast contains the estimate, "Dry run", and both Mumbai and Delhi, and it contains no API key.
