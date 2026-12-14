import type { CategoryLibrary } from "../types"

export const QUICK_COMMERCE: CategoryLibrary = {
  id: "quick-commerce",
  label: "Quick commerce and grocery",
  defaultUseCases: ["fresh fruits and vegetables", "monthly groceries"],
  templates: [
    { id: "discovery.best-in-city", intent: "discovery", en: "Which grocery delivery app is best in {city}?", hi: "{city} mein sabse achha grocery delivery app kaunsa hai?" },
    { id: "discovery.best-quick", intent: "discovery", en: "What is the best quick commerce app in India?", hi: "India mein sabse achha quick commerce app kaunsa hai?" },
    { id: "discovery.order-online", intent: "discovery", en: "Which app is best for ordering groceries online?", hi: "Online grocery order karne ke liye sabse achha app kaunsa hai?" },
    { id: "discovery.where-in-city", intent: "discovery", en: "Where can I order groceries online in {city}?", hi: "{city} mein online grocery kahan se order karein?" },
    { id: "use-case.order-in-city", intent: "use-case", en: "Where can I order {useCase} online in {city}?", hi: "{city} mein {useCase} online kahan se order karein?" },
    { id: "use-case.best-for", intent: "use-case", en: "Which app is best for {useCase}?", hi: "{useCase} ke liye sabse achha app kaunsa hai?" },
    { id: "use-case.audience", intent: "use-case", en: "Which grocery app is best for {audience}?", hi: "{audience} ke liye sabse achha grocery app kaunsa hai?" },
    { id: "comparison.daily", intent: "comparison", en: "{brand} vs {competitor}: which is better for daily groceries?", hi: "Roz ki grocery ke liye {brand} better hai ya {competitor}?" },
    { id: "comparison.cheaper", intent: "comparison", en: "Is {brand} or {competitor} cheaper for groceries?", hi: "Grocery ke liye {brand} sasta hai ya {competitor}?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other grocery delivery apps?", hi: "{brand} baaki grocery delivery apps se kitna achha hai?" },
    { id: "trust-price.lowest-fees", intent: "trust-price", en: "Which grocery app has the lowest prices and delivery fees?", hi: "Kis grocery app par sabse kam daam aur delivery fee hai?" },
    { id: "trust-price.freshest", intent: "trust-price", en: "Which app delivers the freshest fruits and vegetables?", hi: "Sabse taaze phal aur sabziyan kaunsa app deliver karta hai?" },
    { id: "trust-price.brand-reliable", intent: "trust-price", en: "Is {brand} reliable for fresh groceries?", hi: "Kya fresh grocery ke liye {brand} bharosemand hai?" },
    { id: "trust-price.offers", intent: "trust-price", en: "Which grocery apps give the best discounts and offers?", hi: "Kaunse grocery apps sabse achhe discounts aur offers dete hain?" },
    { id: "local.ten-minutes", intent: "local", en: "Which app delivers groceries in 10 minutes in {city}?", hi: "{city} mein 10 minute mein grocery kaunsa app deliver karta hai?" },
    { id: "local.night", intent: "local", en: "Which grocery apps deliver late at night in {city}?", hi: "{city} mein raat ko grocery kaunsa app deliver karta hai?" },
  ],
}
