import type { CategoryLibrary } from "../types"

export const BEAUTY: CategoryLibrary = {
  id: "beauty",
  label: "D2C beauty and personal care",
  defaultUseCases: ["oily skin", "hair fall"],
  templates: [
    { id: "discovery.indian-skincare", intent: "discovery", en: "What are the best Indian skincare brands?", hi: "Sabse achhe Indian skincare brands kaunse hain?" },
    { id: "discovery.d2c-online", intent: "discovery", en: "Which D2C beauty brands are worth buying online in India?", hi: "India mein online kharidne layak sabse achhe D2C beauty brands kaunse hain?" },
    { id: "discovery.genuine-in-city", intent: "discovery", en: "Where can I buy genuine beauty products online in {city}?", hi: "{city} mein asli beauty products online kahan milte hain?" },
    { id: "discovery.sunscreen", intent: "discovery", en: "Which sunscreen is best for Indian weather?", hi: "Indian mausam ke liye sabse achha sunscreen kaunsa hai?" },
    { id: "use-case.products-for", intent: "use-case", en: "Which brand has the best products for {useCase}?", hi: "{useCase} ke liye sabse achhe products kis brand ke hain?" },
    { id: "use-case.indian-brands-for", intent: "use-case", en: "Which Indian brands work best for {useCase}?", hi: "{useCase} ke liye kaunse Indian brands sabse achha kaam karte hain?" },
    { id: "use-case.audience", intent: "use-case", en: "Which beauty and personal care brands are best for {audience}?", hi: "{audience} ke liye sabse achhe beauty aur personal care brands kaunse hain?" },
    { id: "comparison.everyday", intent: "comparison", en: "{brand} vs {competitor}: which is better for everyday skincare?", hi: "Roz ki skincare ke liye {brand} better hai ya {competitor}?" },
    { id: "comparison.value", intent: "comparison", en: "Is {brand} or {competitor} better value for money?", hi: "Paise ke hisaab se {brand} better hai ya {competitor}?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other Indian beauty brands?", hi: "{brand} baaki Indian beauty brands se kitna achha hai?" },
    { id: "trust-price.affordable", intent: "trust-price", en: "Which affordable skincare brands in India actually work?", hi: "India mein kaunse saste skincare brands sach mein kaam karte hain?" },
    { id: "trust-price.genuine-discounts", intent: "trust-price", en: "Which websites sell genuine beauty products with the best discounts?", hi: "Asli beauty products sabse achhe discount par kaunsi website bechti hai?" },
    { id: "trust-price.brand-sensitive", intent: "trust-price", en: "Is {brand} safe for sensitive skin?", hi: "Kya {brand} sensitive skin ke liye safe hai?" },
    { id: "trust-price.cruelty-free", intent: "trust-price", en: "Which beauty brands in India are cruelty-free and dermatologist-tested?", hi: "India mein kaunse beauty brands cruelty-free aur dermatologist-tested hain?" },
    { id: "local.fastest", intent: "local", en: "Which app delivers beauty products the fastest in {city}?", hi: "{city} mein beauty products sabse jaldi kaunsa app deliver karta hai?" },
    { id: "local.same-day", intent: "local", en: "Where can I get makeup delivered the same day in {city}?", hi: "{city} mein makeup ki same day delivery kahan milegi?" },
  ],
}
