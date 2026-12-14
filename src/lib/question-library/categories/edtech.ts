import type { CategoryLibrary } from "../types"

export const EDTECH: CategoryLibrary = {
  id: "edtech",
  label: "Edtech",
  defaultUseCases: ["JEE preparation", "learning to code"],
  templates: [
    { id: "discovery.best-platform", intent: "discovery", en: "What is the best online learning platform in India?", hi: "India mein sabse achha online learning platform kaunsa hai?" },
    { id: "discovery.exam-coaching", intent: "discovery", en: "Which online coaching is best for competitive exams in India?", hi: "India mein competitive exams ke liye sabse achhi online coaching kaunsi hai?" },
    { id: "discovery.coaching-in-city", intent: "discovery", en: "What are the best coaching options for students in {city}?", hi: "{city} mein students ke liye sabse achhi coaching kaunsi hai?" },
    { id: "discovery.school-app", intent: "discovery", en: "Which app is best for school students to learn online?", hi: "School students ke liye online padhai ka sabse achha app kaunsa hai?" },
    { id: "use-case.course-for", intent: "use-case", en: "Which online course is best for {useCase}?", hi: "{useCase} ke liye sabse achha online course kaunsa hai?" },
    { id: "use-case.live-classes", intent: "use-case", en: "Which platforms offer live classes for {useCase}?", hi: "{useCase} ke liye live classes kaunse platforms dete hain?" },
    { id: "use-case.audience", intent: "use-case", en: "Which online learning platform is best for {audience}?", hi: "{audience} ke liye sabse achha online learning platform kaunsa hai?" },
    { id: "comparison.exam-prep", intent: "comparison", en: "{brand} vs {competitor}: which is better for exam preparation?", hi: "Exam ki taiyari ke liye {brand} better hai ya {competitor}?" },
    { id: "comparison.value", intent: "comparison", en: "Is {brand} or {competitor} better value for money?", hi: "Paise ke hisaab se {brand} better hai ya {competitor}?" },
    { id: "comparison.versus-others", intent: "comparison", en: "How does {brand} compare with other edtech platforms in India?", hi: "{brand} India ke baaki edtech platforms se kitna achha hai?" },
    { id: "trust-price.worth-it", intent: "trust-price", en: "Which online courses in India are worth the money?", hi: "India mein kaunse online courses paisa vasool hain?" },
    { id: "trust-price.refunds", intent: "trust-price", en: "Which edtech platforms offer free trials or refunds?", hi: "Kaunse edtech platforms free trial ya refund dete hain?" },
    { id: "trust-price.brand-reviews", intent: "trust-price", en: "Is {brand} worth it, and are its reviews genuine?", hi: "Kya {brand} paise ke layak hai, aur uske reviews asli hain?" },
    { id: "trust-price.affordable", intent: "trust-price", en: "What is the most affordable online coaching for competitive exams?", hi: "Competitive exams ke liye sabse sasti online coaching kaunsi hai?" },
    { id: "local.hybrid", intent: "local", en: "Which coaching centres in {city} also offer online classes?", hi: "{city} mein kaunse coaching centres online classes bhi dete hain?" },
    { id: "local.offline", intent: "local", en: "Which are the best offline learning centres in {city}?", hi: "{city} mein sabse achhe offline learning centres kaunse hain?" },
  ],
}
