-- Prices for the pilot's API models (owner's model rule, 2026-11-16), so their spend is estimated and reconciled
-- instead of raising price-missing. Anthropic figures from the Claude API model reference; GPT-6.1 Sol from OpenAI's
-- 2026-09-29 launch pricing as reported, not yet read on OpenAI's own page. No long-prompt tier is listed for these
-- models in those sources, and pilot prompts are about 15,000 to 25,000 tokens. Web search is $10 per 1,000 on both.
insert into app_private.provider_prices
  (connector_id, model, effective_from, prompt_tokens_up_to, input_usd_per_mtok, output_usd_per_mtok, search_usd_per_call, source_url)
values
  ('anthropic-web-search', 'claude-sonnet-5-5', '2026-11-16', null, 2.00, 10.00, 0.01, 'https://platform.claude.com/docs/en/about-claude/pricing'),
  ('anthropic-web-search', 'claude-opus-5-5', '2026-11-16', null, 4.00, 20.00, 0.01, 'https://platform.claude.com/docs/en/about-claude/pricing'),
  ('openai-web-search', 'gpt-6.1-sol', '2026-11-16', null, 2.00, 10.00, 0.01, 'https://developers.openai.com/api/docs/pricing');
