import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { CityBreakdown } from "@/components/overview/city-breakdown"

describe("city breakdown", () => {
  it("shows each city's score with the competitors, other recommended businesses and domains behind it", () => {
    render(
      <CityBreakdown
        cities={[
          { id: "delhi", name: "Delhi", score: 25, answers: 4, named: { score: 25, range: null, answers: 4 }, recommended: { score: 50, range: null, answers: 4 }, competitors: [{ name: "PharmEasy", coverage: 75 }], alsoRecommended: [{ name: "turantRx", count: 2 }, { name: "Farmako", count: 1 }], domains: [{ domain: "delhi.example", count: 2 }] },
          { id: "pune", name: "Pune", score: null, answers: 0, competitors: [], alsoRecommended: [], domains: [] },
        ]}
      />,
    )

    expect(screen.getByText("Recommended by city")).toBeVisible()
    expect(screen.getByText("Recommended 4 labelled")).toBeVisible()
    expect(screen.getByText("Named: 1 of 4 from 4 discovery answers.")).toBeVisible()
    expect(screen.getByText("PharmEasy (75%)")).toBeVisible()
    expect(screen.getByText("delhi.example (2)")).toBeVisible()
    expect(screen.getAllByText("Other businesses named")).toHaveLength(2)
    expect(screen.getByText("turantRx (2), Farmako (1)")).toBeVisible()
    expect(screen.getByText("No other business named.")).toBeVisible()
    expect(screen.getAllByText("Recommended: not measured yet").length).toBeGreaterThan(0)
    expect(screen.getByText("No competitor named.")).toBeVisible()
    expect(screen.queryByText(/API|consumer/)).not.toBeInTheDocument()
  })

  it("renders nothing for reports without cities", () => {
    const { container } = render(<CityBreakdown cities={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
