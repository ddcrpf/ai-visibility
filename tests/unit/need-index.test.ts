import { describe, expect, it } from "vitest"
import { differenceRange, estimateIndex, indexDraws, type IndexAnswer } from "../../src/server/measurement/analysis/need-index"

function answers(need: string, wording: string, yes: number, no: number, unclear = 0, city?: string): IndexAnswer[] {
  const make = (score: number | null) => ({ need, wording, score, ...(city === undefined ? {} : { city }) })
  return [...Array(yes).fill(make(1)), ...Array(no).fill(make(0)), ...Array(unclear).fill(make(null))]
}

describe("need index", () => {
  it("averages wordings inside a need before averaging needs, whatever the answer counts", () => {
    const estimate = estimateIndex([...answers("a", "a1", 9, 0), ...answers("a", "a2", 0, 1), ...answers("b", "b1", 0, 2)])
    // Pooled it would be 9 of 12 = 0.75; need a is (1 + 0) / 2 and need b is 0.
    expect(estimate.value).toBe(0.25)
    expect(estimate.byNeed).toEqual([
      { need: "a", value: 0.5, decided: 10, undecided: 0, sum: 9 },
      { need: "b", value: 0, decided: 2, undecided: 0, sum: 0 },
    ])
  })

  it("gives each city equal weight", () => {
    const estimate = estimateIndex([...answers("a", "a1", 9, 0, 0, "mumbai"), ...answers("a", "a1", 0, 1, 0, "delhi")])
    expect(estimate.value).toBe(0.5)
    expect(estimate.byCity.map(({ city, value }) => [city, value])).toEqual([["mumbai", 1], ["delhi", 0]])
  })

  it("leaves undecided answers out of the rate and bounds what they could change", () => {
    const estimate = estimateIndex(answers("a", "a1", 1, 1, 2))
    expect(estimate).toMatchObject({ value: 0.5, decided: 2, undecided: 2, ifUndecidedHigh: 0.75, ifUndecidedLow: 0.25 })
  })

  it("withholds the score when a need has no decided answer in a city", () => {
    const estimate = estimateIndex([...answers("a", "a1", 1, 1, 0, "mumbai"), ...answers("b", "b1", 1, 0, 0, "mumbai"), ...answers("a", "a1", 1, 0, 0, "delhi"), ...answers("b", "b1", 0, 0, 1, "delhi")])
    expect(estimate.value).toBeNull()
    expect(estimate.range).toBeNull()
    expect(estimate.missing).toEqual(["delhi/b"])
    expect(estimate.byCity[0]).toMatchObject({ city: "mumbai", value: 0.75 })
  })

  it("simulates a range that holds the value, is repeatable, and narrows with more answers", () => {
    const small = estimateIndex([...answers("a", "a1", 2, 1), ...answers("b", "b1", 1, 2)])
    const large = estimateIndex([...answers("a", "a1", 200, 100), ...answers("b", "b1", 100, 200)])
    expect(small.value).toBe(0.5)
    expect(small.range!.low).toBeLessThan(0.5)
    expect(small.range!.high).toBeGreaterThan(0.5)
    expect(estimateIndex([...answers("a", "a1", 2, 1), ...answers("b", "b1", 1, 2)]).range).toEqual(small.range)
    expect(large.range!.high - large.range!.low).toBeLessThan((small.range!.high - small.range!.low) / 3)
    expect(large.range!.high - large.range!.low).toBeGreaterThan(0.04)
  })

  it("holds the true score in roughly 9 of 10 simulated studies of the pilot's shape", () => {
    let seed = 11
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    let covered = 0
    for (let study = 0; study < 60; study += 1) {
      const drawn: IndexAnswer[] = []
      let truth = 0
      for (let need = 0; need < 12; need += 1) for (let wording = 0; wording < 3; wording += 1) {
        const rate = 0.1 + 0.4 * random()
        truth += rate / 36
        for (let repeat = 0; repeat < 3; repeat += 1) drawn.push({ need: `n${need}`, wording: `w${wording}`, score: random() < rate ? 1 : 0 })
      }
      const { range } = estimateIndex(drawn, [1, 0], study + 1)
      if (range!.low <= truth && truth <= range!.high) covered += 1
    }
    expect(covered).toBeGreaterThanOrEqual(51)
    // 60 simulated studies of 4,000 draws each: about 3 s alone, over the 5 s default when the whole suite runs.
  }, 30_000)

  it("still allows a positive rate when no answer said yes", () => {
    const estimate = estimateIndex(answers("a", "a1", 0, 9))
    expect(estimate.value).toBe(0)
    expect(estimate.range!.high).toBeGreaterThan(0)
  })

  it("scores a paired difference on the same answers", () => {
    const paired: IndexAnswer[] = [1, 1, 1, 0, -1].map((score) => ({ need: "a", wording: "a1", score }))
    const estimate = estimateIndex(paired, [1, 0, -1])
    expect(estimate.value).toBe(0.4)
    expect(estimate.range!.low).toBeLessThan(0.4)
    expect(estimate.range!.low).toBeGreaterThanOrEqual(-1)
  })

  it("gives the range of a difference between two separately collected scores", () => {
    const range = differenceRange(indexDraws(answers("a", "a1", 90, 10), [1, 0], 1), indexDraws(answers("a", "a1", 10, 90), [1, 0], 2))
    expect(range!.low).toBeGreaterThan(0.6)
    expect(range!.high).toBeLessThan(0.95)
    expect(differenceRange(null, [1])).toBeNull()
  })
})
