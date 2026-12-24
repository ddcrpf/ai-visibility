/** Customer-facing names for measurement targets stored on a snapshot. */
const TARGET_LABELS: Record<string, string> = {
  "openai-web-search": "OpenAI API (web search) · estimate",
  "anthropic-web-search": "Anthropic API (web search) · estimate",
  "gemini-google-search": "Gemini API (Google Search) · estimate",
  "google-ai-overview": "Google AI Overviews (licensed feed)",
  "chatgpt-consumer": "ChatGPT consumer app (licensed feed)",
  "apify-google-aio": "Google AI Overviews via Apify",
  "apify-chatgpt": "ChatGPT via Apify (country)",
  "brightdata-google-aio": "Google AI Overviews (licensed feed)",
  "brightdata-chatgpt": "ChatGPT consumer app (licensed feed)",
  "fake-web": "Fake target (development only)",
}

export function targetLabel(targetKey: string): string {
  return TARGET_LABELS[targetKey] ?? targetKey
}

export function isFakeTarget(targetKey: string): boolean {
  return targetKey === "fake-web"
}
