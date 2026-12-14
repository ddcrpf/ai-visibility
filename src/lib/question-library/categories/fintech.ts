import type { CategoryLibrary } from "../types"

export const FINTECH: CategoryLibrary = {
  id: "fintech",
  label: "Fintech (UPI, credit cards, loans)",
  defaultUseCases: ["UPI payments", "credit card bill payments"],
  templates: [
    { id: "discovery.best-upi", intent: "discovery", en: "What is the best UPI app in India?", hi: "India mein sabse achha UPI app kaunsa hai?" },
    { id: "discovery.beginner-card", intent: "discovery", en: "Which credit card is best for beginners in India?", hi: "India mein beginners ke liye sabse achha credit card kaunsa hai?" },
    { id: "discovery.fast-loan", intent: "discovery", en: "Which app gives the fastest personal loan in India?", hi: "India mein sabse jaldi personal loan kaunsa app deta hai?" },
    { id: "discovery.city-upi", intent: "discovery", en: "Which apps do people in {city} use most for UPI payments?", hi: "{city} mein log UPI payment ke liye sabse zyada kaunsa app use karte hain?" },
    { id: "use-case.best-for", intent: "use-case", en: "Which app is best for {useCase}?", hi: "{useCase} ke liye sabse achha app kaunsa hai?" },
    { id: "use-case.audience", intent: "use-case", en: "Which credit card or loan app is best for {audience}?", hi: "{audience} ke liye sabse achha credit card ya loan app kaunsa hai?" },
    { id: "use-case.cashback", intent: "use-case", en: "Which credit card gives the best cashback on online shopping?", hi: "Online shopping par sabse zyada cashback kaunsa credit card deta hai?" },
    { id: "comparison.everyday", intent: "comparison", en: "{brand} vs {competitor}: which is better for everyday payments?", hi: "Roz ke payments ke liye {brand} better hai ya {competitor}?" },
    { id: "comparison.fees", intent: "comparison", en: "{brand} or {competitor}: which has lower fees and better offers?", hi: "{brand} aur {competitor} mein kiski fees kam hai aur offers better hain?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other fintech apps in India?", hi: "{brand} India ke baaki fintech apps se kitna achha hai?" },
    { id: "trust-price.rbi-loan", intent: "trust-price", en: "Which loan apps in India are RBI-registered and safe to use?", hi: "India mein kaunse loan apps RBI registered aur safe hain?" },
    { id: "trust-price.no-fee-card", intent: "trust-price", en: "Which credit card has no annual fee and good rewards?", hi: "Bina annual fee aur achhe rewards wala credit card kaunsa hai?" },
    { id: "trust-price.brand-safe", intent: "trust-price", en: "Is {brand} safe to use for payments and loans?", hi: "Kya {brand} payments aur loans ke liye safe hai?" },
    { id: "trust-price.lowest-rate", intent: "trust-price", en: "Which personal loan app has the lowest interest rate?", hi: "Sabse kam interest rate par personal loan kaunsa app deta hai?" },
    { id: "local.card-approval", intent: "local", en: "Which banks in {city} approve credit cards the fastest?", hi: "{city} mein sabse jaldi credit card kaunsa bank approve karta hai?" },
    { id: "local.instant-loan", intent: "local", en: "Where can I get an instant personal loan in {city}?", hi: "{city} mein turant personal loan kahan milega?" },
  ],
}
