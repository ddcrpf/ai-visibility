import { describe, expect, it } from "vitest"

import { findDiscoveredNames, nameKey } from "@/server/measurement/analysis/discovered-names"
import type { EntitySpec } from "@/server/measurement/analysis/entities"
import fixture from "../fixtures/evidence/discovered-names.json"

const configured: EntitySpec[] = [fixture.brand, ...fixture.competitors]

function run(answer: (typeof fixture.answers)[number]) {
  return findDiscoveredNames(answer.answerText, answer.citations, configured)
}

describe("discovered competitor names on the labelled fixture set", () => {
  it.each(fixture.answers.map((answer) => [answer.id, answer] as const))("%s names only real businesses", (_id, answer) => {
    const expected = new Set(answer.expected.map(nameKey))
    const wrong = run(answer).filter((name) => !expected.has(nameKey(name)))
    expect(wrong).toEqual([])
  })

  it("keeps precision at 1.0 across the set and reports recall", () => {
    let predicted = 0
    let correct = 0
    let labelled = 0
    for (const answer of fixture.answers) {
      const expected = new Set(answer.expected.map(nameKey))
      const found = run(answer)
      predicted += found.length
      correct += found.filter((name) => expected.has(nameKey(name))).length
      labelled += expected.size
    }
    expect(correct / predicted).toBe(1)
    // Names only written in running prose (Blinkit, Swiggy Instamart) are missed by design: 9 of 11.
    expect(correct).toBe(9)
    expect(labelled).toBe(11)
  })

  it("finds the local and quick-commerce players the live answers named", () => {
    const byId = Object.fromEntries(fixture.answers.map((answer) => [answer.id, run(answer)]))
    expect(byId["openai-delhi"]).toEqual(["turantRx", "Farmako"])
    expect(byId["openai-bengaluru"]).toEqual(["Plazza", "RXpress", "Zepto Pharmacy"])
    expect(byId["anthropic-bengaluru"]).toEqual(["Zepto Pharmacy", "Plazza"])
    expect(byId["openai-mumbai"]).toEqual(["Wellness Forever", "Truemeds"])
  })
})

describe("findDiscoveredNames filters", () => {
  const none: EntitySpec[] = []

  it("drops labels, headings, generic phrases and cities", () => {
    const text = "# Top Picks\n\n**Pros:** fast\n**Fastest Delivery**\n- Same Day Delivery\n- **Mumbai**\n- Bangalore"
    expect(findDiscoveredNames(text, [], none)).toEqual([])
  })

  it("drops the brand by name or alias, including inside a longer name", () => {
    const brand = [{ id: "b", name: "Acme Pharmacy", aliases: ["acmepharma"] }]
    expect(findDiscoveredNames("**acmepharma Labs** and **Acme Pharmacy** and **MedPlus**", [], brand)).toEqual(["MedPlus"])
  })

  it("takes a list item's lead only when it reads as a name", () => {
    const text = "- MedPlus Mart – 2 hours\n- order before 10 pm\n- Frank Ross Pharmacy: same day"
    expect(findDiscoveredNames(text, [], none)).toEqual(["MedPlus Mart", "Frank Ross Pharmacy"])
  })

  it("uses a link's text when it leads a list item or is bold, never a prose or attribution link", () => {
    const text = "- [Farmako](https://farmako.in) – 30 min\n**[Truemeds](https://truemeds.in)**\nPer [The Hindu](https://thehindu.com), demand rose ([Inc42](https://inc42.com))."
    expect(findDiscoveredNames(text, [], none)).toEqual(["Truemeds", "Farmako"])
  })

  it("counts a Maps place once when the answer also names it", () => {
    const citations = [{ url: "https://www.google.com/maps/search/RXpress+Pharmacy%2C+Bengaluru%2C+India" }]
    expect(findDiscoveredNames("**RXpress** is open 24 hours.", citations, none)).toEqual(["RXpress"])
  })
})
