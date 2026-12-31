# Roadmap

The measurement loop, the codebook judge, the quickstart, and the collectors below are in the repository. These are the next pieces, not commitments with dates.

## Known limit: score ranges of 0 to 0 and 100 to 100

A recommended score of 0 or 100 can still show a simulated range of 0 to 0 or 100 to 100. That width is left as it is for now.

## Known limit: two processes resuming the same quickstart run

Two CLI processes can resume the same run at once. Each can repeat paid collection, and the last save replaces the stored answers. Do not start a second resume of a run that is already running.

## MCP server

A small MCP server that can start a dry run, read a stored quickstart result, and explain a label, so an editor can ask "what did the last Mumbai run recommend?" without a hosted account.

## Fix tickets that reopen on regression

When a page change is supposed to fix a lost question, record the question, the city, and the label that should hold. A later run that misses it reopens the ticket. The idea is borrowed from regression tracking, not from a particular vendor's product.

## More collectors

- Gemini grounding with Google Search is implemented and tested with a fake response. It has not been verified against a live key in this repository.
- Perplexity is not implemented. A collector should declare location support the same way the others do and stay behind an API key.
- Apify Google AI Overviews (`apify/google-search-scraper`, city via `locationUule`) and Apify ChatGPT (`countryCode` only) are implemented and fake-tested. Live actor output can drift; keep the parsers covered by fixtures.

## Monthly India recommendation index

A published, repeatable run: the same questions, the same cities, the same collectors, the same codebook, with the spend cap and the raw answers. No real client brand. The index is a report someone can recompute, not a scoreboard we host.

## Hand-label tool and judge agreement

`npm run agree` exports a sheet and computes Cohen's kappa per label. Still to build: a small local UI to apply the labels in `docs/codebook.md`, and a checked-in sample of human labels (fictional answers only) so agreement can be reported in CI without a paid judge call.
