export const surfaceLogos: Record<string, string> = {
  chatgpt: "/brand-assets/chatgpt.png",
  "google-ai-overviews": "/brand-assets/gemini.webp",
  claude: "/brand-assets/claude.webp",
  "openai-web-search": "/brand-assets/chatgpt.png",
  "anthropic-web-search": "/brand-assets/claude.webp",
  "gemini-google-search": "/brand-assets/gemini.webp",
}

const brandLogos: Record<string, string> = {
  ChatGPT: surfaceLogos.chatgpt,
  "Google AI Overviews": surfaceLogos["google-ai-overviews"],
  Gemini: "/brand-assets/gemini.webp",
  Claude: surfaceLogos.claude,
  Perplexity: "/brand-assets/perplexity.png",
}

const domainLogos: Record<string, string> = {
  "reddit.com": "/brand-assets/reddit.png",
  "linkedin.com": "/brand-assets/linkedin.png",
  "searchengineland.com": "/brand-assets/search-engine-land.png",
  "wikipedia.org": "/brand-assets/wikipedia.png",
}

export function getBrandLogo(name: string) {
  return brandLogos[name]
}

export function getDomainLogo(domain: string) {
  return domainLogos[domain.replace(/^www\./, "")]
}
