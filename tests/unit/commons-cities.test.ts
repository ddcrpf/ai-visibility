import { describe, expect, it } from "vitest"

import { searchCities } from "@/server/commons/city-search"
import { suggestBrands } from "@/server/commons/brands"
import { brandsForQuestion } from "@/server/commons/catalog"

describe("city search and brand suggestions", () => {
  it("tells apart cities that share a name and does not need the browser to hold the list", () => {
    const austin = searchCities("Austin")
    expect(austin.some((city) => city.label.includes("Texas"))).toBe(true)
    expect(austin.some((city) => city.label.includes("Minnesota"))).toBe(true)
    const hyderabad = searchCities("Hyderabad")
    expect(hyderabad.some((city) => city.country === "IN")).toBe(true)
    expect(hyderabad.some((city) => city.country === "PK")).toBe(true)
    expect(searchCities("Berlin").some((city) => city.country === "DE")).toBe(true)
  })

  it("suggests known brands from bold text and list items", () => {
    const answer = "## Top picks\n\n**Harbor Gel** is light.\n\n- **Lumen Fluid** — thinner\n- Northstar is widely sold"
    const names = suggestBrands(answer, brandsForQuestion("example-oily-sunscreen")).map((item) => item.name)
    expect(names).toContain("Harbor")
    expect(names).toContain("Lumen")
    expect(names).toContain("Northstar")
  })
})
