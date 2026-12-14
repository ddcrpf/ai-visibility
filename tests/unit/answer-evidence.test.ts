import { describe, expect, it } from "vitest"

import { findAnswerLinks } from "@/server/measurement/analysis/answer-links"
import { isMapLink, placeFromLink } from "@/server/measurement/analysis/places"
import { scoreRun, type ObservationInput } from "@/server/measurement/analysis/scoring"
import { MAX_INLINE_CITATIONS, collectCitations } from "@/server/measurement/connectors/json-guards"

const MAPS_PLAZZA = "https://www.google.com/maps/search/Plazza%2C+Bengaluru%2C+India?utm_source=openai"

describe("inline-link citations", () => {
  it("reads markdown and bare links in order, without trailing punctuation", () => {
    const text = "See [BW Disrupt](https://www.bwdisrupt.com/a) and https://inc42.com/b. Also (https://x.in/c)"
    expect(findAnswerLinks(text).map(({ url, text: title }) => [url, title])).toEqual([
      ["https://www.bwdisrupt.com/a", "BW Disrupt"],
      ["https://inc42.com/b", ""],
      ["https://x.in/c", ""],
    ])
  })

  it("adds answer links after structured citations, deduplicated after stripping utm params", () => {
    const notes = [{ url: "https://example.com/a?utm_source=openai", title: "A" }]
    const text = "Per [A again](https://example.com/a) and [BW Disrupt](https://www.bwdisrupt.com/x?utm_medium=chat&id=7)."
    expect(collectCitations(notes, text)).toEqual([
      { url: "https://example.com/a", title: "A", kind: "search" },
      { url: "https://www.bwdisrupt.com/x?id=7", title: "BW Disrupt", kind: "written" },
    ])
  })

  it("records citations from an answer that has inline links and no citation blocks", () => {
    expect(collectCitations([], "Zepto delivers fast ([BW Disrupt](https://www.bwdisrupt.com/zepto)).")).toEqual([
      { url: "https://www.bwdisrupt.com/zepto", title: "BW Disrupt", kind: "written" },
    ])
  })

  it("skips links that are not plain http(s) and caps how many inline links are added", () => {
    expect(collectCitations([{ url: "javascript:alert(1)" }, { url: "https://u:p@x.com/" }], "")).toEqual([])
    const many = Array.from({ length: MAX_INLINE_CITATIONS + 5 }, (_, i) => `https://site${i}.com/`).join(" ")
    expect(collectCitations([{ url: "https://kept.com/" }], many)).toHaveLength(MAX_INLINE_CITATIONS + 1)
  })
})

describe("Google Maps places", () => {
  it("recognises place, search, query and short map links and nothing else on google.com", () => {
    expect(isMapLink(MAPS_PLAZZA)).toBe(true)
    expect(isMapLink("https://maps.google.co.in/?q=MedPlus")).toBe(true)
    expect(isMapLink("https://maps.app.goo.gl/AbC123")).toBe(true)
    expect(isMapLink("https://www.google.com/search?q=pharmacy")).toBe(false)
    expect(isMapLink("https://goo.gl/abc")).toBe(false)
  })

  it("decodes the business name and the launch-list city", () => {
    expect(placeFromLink(MAPS_PLAZZA)).toEqual({ name: "Plazza", city: "bengaluru" })
    expect(placeFromLink("https://www.google.com/maps/place/Wellness+Forever+Chemist/@19.07,72.87,15z")).toEqual({ name: "Wellness Forever Chemist" })
    expect(placeFromLink("https://maps.google.com/?q=Farmako,+Sector+18,+New+Delhi")).toEqual({ name: "Farmako", city: "delhi" })
    expect(placeFromLink("https://maps.app.goo.gl/AbC123")).toBeNull()
    expect(placeFromLink("https://www.google.com/maps/search/Bangalore")).toBeNull()
  })

  it("keeps map links out of cited domains and records them as places and discovered names", () => {
    const observation: ObservationInput = {
      taskId: "t1", targetKey: "openai-web-search", questionId: "q1", questionKind: "discovery", city: "bengaluru",
      answerText: "1. **Plazza** - 10 minutes\n2. **RXpress** - 24 hours",
      citations: [{ url: MAPS_PLAZZA, title: "" }, { url: "https://inc42.com/plazza", title: "" }],
    }
    const result = scoreRun({
      plannedByTarget: { "openai-web-search": 1 }, failedByTarget: {}, unavailable: [], observations: [observation],
      brand: { id: "b", name: "Acme Pharmacy", aliases: [] }, competitors: [], cities: ["bengaluru"],
    })
    expect(result.targets[0].topDomains).toEqual([{ domain: "inc42.com", count: 1 }])
    expect(result.evidence[0]).toMatchObject({ domains: ["inc42.com"], places: [{ name: "Plazza", city: "bengaluru" }], named: ["Plazza", "RXpress"] })
    expect(result.cities?.[0].discovered).toEqual([{ name: "Plazza", count: 1 }, { name: "RXpress", count: 1 }])
    expect(result.targets[0].discovered).toEqual([{ name: "Plazza", count: 1 }, { name: "RXpress", count: 1 }])
  })
})
