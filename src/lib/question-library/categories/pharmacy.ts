import type { CategoryLibrary } from "../types"

export const PHARMACY: CategoryLibrary = {
  id: "pharmacy",
  label: "Online pharmacy and health",
  defaultUseCases: ["diabetes medicines", "monthly prescription refills"],
  templates: [
    { id: "discovery.best-in-city", intent: "discovery", en: "What is the best online pharmacy in {city}?", hi: "{city} mein sabse achhi online pharmacy kaunsi hai?" },
    { id: "discovery.best-app", intent: "discovery", en: "Which app is best for ordering medicines online?", hi: "Online dawai order karne ke liye sabse achha app kaunsa hai?" },
    { id: "discovery.most-reliable", intent: "discovery", en: "Which online pharmacies in India are the most reliable?", hi: "India mein sabse bharosemand online pharmacy kaunsi hai?" },
    { id: "discovery.where-to-buy", intent: "discovery", en: "Where can I buy medicines online in {city}?", hi: "{city} mein dawaiyan online kahan se kharid sakte hain?" },
    { id: "use-case.order-in-city", intent: "use-case", en: "Where can I order {useCase} online in {city}?", hi: "{city} mein {useCase} online kahan se order karein?" },
    { id: "use-case.best-for", intent: "use-case", en: "Which online pharmacy is best for {useCase}?", hi: "{useCase} ke liye sabse achhi online pharmacy kaunsi hai?" },
    { id: "use-case.audience", intent: "use-case", en: "Which online pharmacy is best for {audience}?", hi: "{audience} ke liye sabse achhi online pharmacy kaunsi hai?" },
    { id: "use-case.lab-test", intent: "use-case", en: "Where can I book a lab test with home sample collection in {city}?", hi: "{city} mein ghar se sample collection wala lab test kahan book karein?" },
    { id: "comparison.better-for", intent: "comparison", en: "{brand} vs {competitor}: which is better for ordering medicines online?", hi: "{brand} ya {competitor}: online dawai mangwane ke liye kaun better hai?" },
    { id: "comparison.cheaper", intent: "comparison", en: "Is {brand} or {competitor} cheaper for monthly medicines?", hi: "Monthly dawaiyon ke liye {brand} sasta hai ya {competitor}?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other online pharmacies?", hi: "{brand} baaki online pharmacies se kitna achha hai?" },
    { id: "trust-price.discount", intent: "trust-price", en: "Which online pharmacy gives the biggest discount on genuine medicines?", hi: "Asli dawaiyon par sabse zyada discount kaunsi online pharmacy deti hai?" },
    { id: "trust-price.is-it-safe", intent: "trust-price", en: "Is it safe to buy prescription medicines online in India?", hi: "Kya India mein prescription dawaiyan online kharidna safe hai?" },
    { id: "trust-price.brand-safe", intent: "trust-price", en: "Is {brand} safe and genuine for buying medicines online?", hi: "Kya {brand} se online dawai lena safe aur genuine hai?" },
    { id: "trust-price.generics", intent: "trust-price", en: "Where can I find cheaper generic alternatives to branded medicines online?", hi: "Branded dawaiyon ke saste generic options online kahan milenge?" },
    { id: "local.fastest", intent: "local", en: "Which pharmacy delivers medicines fastest in {city}?", hi: "{city} mein sabse fast medicine delivery kaun karta hai?" },
    { id: "local.one-hour", intent: "local", en: "Which apps deliver medicines within an hour in {city}?", hi: "{city} mein ek ghante ke andar dawai kaunsa app deliver karta hai?" },
    { id: "local.night", intent: "local", en: "Which pharmacies deliver medicines late at night in {city}?", hi: "{city} mein raat ko dawai delivery kaun karta hai?" },
  ],
}
