-- Capacity target: 100 reports started at once (3 questions x 2 providers = 600 provider calls) finish within
-- 5-10 minutes. Live web-search calls take about 5-9 s (OpenAI) and 8-15 s (Anthropic), so Anthropic bounds the
-- drain: 300 calls x ~11.5 s / 4 slots is about 14 minutes, / 8 slots about 7 minutes. Raise the per-provider cap
-- to 8 and the global cap to 16 (8 per provider for both live providers). Tenant (3) and run (2) caps stay: with
-- many organizations the provider caps bind first, and the run cap keeps one report from taking every slot.
update app_private.worker_limits
set global_concurrency = 16, provider_concurrency = 8, updated_at = now()
where singleton;
