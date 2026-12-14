/** Small words allowed in lowercase inside a business name ("Bank of Baroda", "Marks & Spencer"). */
export const NAME_CONNECTORS: ReadonlySet<string> = new Set(["&", "and", "of", "the", "by", "for", "de", "at", "+", "|", "-"])

/**
 * Words that cannot make a name on their own: answer headings, labels and category words. A candidate made only of
 * these (plus connectors, numbers and city names) is a heading such as "Fastest Delivery Apps", not a business.
 */
export const GENERIC_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "in", "on", "with", "to", "or", "vs", "your", "my", "our", "you", "me", "it", "this", "that", "these",
  "best", "top", "good", "great", "better", "leading", "popular", "trusted", "reliable", "cheapest", "cheap", "affordable",
  "fast", "faster", "fastest", "quick", "quicker", "quickest", "express", "instant", "rapid", "same", "day", "same-day",
  "next", "hour", "hours", "hrs", "minute", "minutes", "mins", "min", "time", "times", "speed", "eta", "24/7",
  "delivery", "deliveries", "delivers", "online", "offline", "app", "apps", "website", "websites", "service", "services",
  "platform", "platforms", "option", "options", "alternative", "alternatives", "choice", "choices", "pick", "picks",
  "pharmacy", "pharmacies", "medicine", "medicines", "medical", "chemist", "chemists", "drugstore", "store", "stores",
  "shop", "shops", "local", "nearby", "near", "city", "cities", "area", "areas", "zone", "zones", "location", "locations",
  "commerce", "quick-commerce", "q-commerce", "e-commerce", "ecommerce", "grocery", "groceries", "healthcare", "health",
  "prescription", "prescriptions", "rx", "generic", "generics", "otc", "order", "orders", "ordering", "checkout",
  "price", "prices", "pricing", "cost", "costs", "fee", "fees", "free", "discount", "discounts", "offer", "offers", "deal",
  "deals", "cashback", "coupon", "coupons", "availability", "available", "coverage", "stock", "range", "selection",
  "pros", "cons", "note", "notes", "tip", "tips", "summary", "conclusion", "recommendation", "recommendations", "verdict",
  "overview", "key", "features", "feature", "highlights", "why", "how", "what", "which", "when", "where", "who",
  "choose", "choosing", "bottom", "line", "takeaway", "takeaways", "important", "caveat", "caveats", "disclaimer",
  "rating", "ratings", "review", "reviews", "customer", "customers", "support", "partner", "partners", "network",
  "step", "steps", "first", "second", "third", "also", "other", "others", "more", "less", "most", "yes", "no", "not",
  "update", "updates", "news", "source", "sources", "reference", "references", "link", "links", "map", "maps", "india",
  "indian", "national", "nationwide", "metro", "metros", "tier", "fastest-delivery", "real-time", "tracking", "pan-india",
])
