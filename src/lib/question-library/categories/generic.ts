import type { CategoryLibrary } from "../types"

/** Works for any category given a plain noun phrase for what the brand sells, for example "running shoes". */
export const GENERIC: CategoryLibrary = {
  id: "other",
  label: "Other (describe what you sell)",
  defaultUseCases: [],
  templates: [
    { id: "discovery.best-brands", intent: "discovery", en: "What are the best brands for {category} in India?", hi: "India mein {category} ke liye sabse achhe brands kaunse hain?" },
    { id: "discovery.recommended-in-city", intent: "discovery", en: "Which brand do people in {city} recommend for {category}?", hi: "{city} mein log {category} ke liye kaunsa brand recommend karte hain?" },
    { id: "discovery.where-online", intent: "discovery", en: "Where can I get {category} online in India?", hi: "India mein {category} online kahan milega?" },
    { id: "use-case.best-for", intent: "use-case", en: "For {useCase}, which brand of {category} is best?", hi: "{useCase} ke liye {category} ka sabse achha brand kaunsa hai?" },
    { id: "use-case.audience", intent: "use-case", en: "For {audience}, which brand of {category} is best?", hi: "{audience} ke liye {category} ka sabse achha brand kaunsa hai?" },
    { id: "comparison.better-for", intent: "comparison", en: "{brand} vs {competitor}: which is better for {category}?", hi: "{category} ke liye {brand} better hai ya {competitor}?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other brands of {category}?", hi: "{brand} {category} ke baaki brands se kitna achha hai?" },
    { id: "trust-price.most-trusted", intent: "trust-price", en: "Which brands are the most trusted for {category} in India?", hi: "India mein {category} ke liye sabse bharosemand brands kaunse hain?" },
    { id: "trust-price.best-value", intent: "trust-price", en: "Which brand offers the best value for money for {category} in India?", hi: "India mein {category} ke liye paise ke hisaab se sabse achha brand kaunsa hai?" },
    { id: "trust-price.brand-trust", intent: "trust-price", en: "Is {brand} a trustworthy choice for {category}?", hi: "Kya {category} ke liye {brand} bharosemand hai?" },
    { id: "local.fast-delivery", intent: "local", en: "Where can I get {category} with fast delivery in {city}?", hi: "{city} mein {category} jaldi delivery ke saath kahan milega?" },
    { id: "local.available", intent: "local", en: "Which brands of {category} are easy to find in {city}?", hi: "{city} mein {category} ke kaunse brands aasani se milte hain?" },
  ],
}
