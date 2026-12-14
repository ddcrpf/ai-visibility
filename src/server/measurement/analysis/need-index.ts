/**
 * The score of one brand on one surface, built need by need (methodology notes 3.3, 4.6: "If one intent has more
 * wordings, average within intent before averaging intents"): the mean over wordings inside a need, then the equal
 * mean over needs, then the equal mean over cities. Collection volume never chooses the weights.
 */
export type IndexAnswer = {
  need: string
  wording: string
  /** Absent for answers collected without a city; they form one stratum. */
  city?: string
  /** 1 or 0 for a rate, or -1/0/1 for a paired difference. Null is an undecided label, left out of the rate (book 3.2). */
  score: number | null
}

export type IndexRange = { low: number; high: number }

export type IndexEstimate = {
  /** Null when some need has no decided answer in some city: the cell keeps its weight instead of being averaged away. */
  value: number | null
  /**
   * Range from re-drawing every cell's answers and passing each draw through the fixed weights (the middle 95% of
   * draws). It covers repeat-to-repeat variation only: not the choice of needs and wordings, and not labelling
   * error. Checked by simulation on the pilot's shape (12 needs x 3 wordings x 3 repeats): it held the true score
   * in 91 to 94 of 100 studies, and in about 86 of 100 for a brand recommended 2% of the time.
   */
  range: IndexRange | null
  decided: number
  undecided: number
  /** The value if every undecided answer had the highest or the lowest possible score. */
  ifUndecidedHigh: number | null
  ifUndecidedLow: number | null
  /** "city/need" pairs with no decided answer. */
  missing: string[]
  /** One entry per city; empty when the answers carry no city. */
  byCity: Array<{ city: string; value: number | null; range: IndexRange | null }>
  /** Equal mean over cities of each need's mean over wordings, with the need's pooled counts. */
  byNeed: Array<{ need: string; value: number | null; decided: number; undecided: number; sum: number }>
}

type Cell = { counts: Map<number, number>; undecided: number }
type Cells = Map<string, Map<string, Map<string, Cell>>>
type Rate = (cell: Cell) => number | null

const DRAWS = 4000
const NO_CITY = ""
const round = (value: number) => Math.round(value * 10_000) / 10_000

function mean(values: readonly (number | null)[]): number | null {
  if (values.length === 0 || values.some((value) => value === null)) return null
  return (values as number[]).reduce((sum, value) => sum + value, 0) / values.length
}

function toCells(answers: readonly IndexAnswer[]): Cells {
  const cells: Cells = new Map()
  for (const answer of answers) {
    const city = cells.get(answer.city ?? NO_CITY) ?? new Map<string, Map<string, Cell>>()
    cells.set(answer.city ?? NO_CITY, city)
    const need = city.get(answer.need) ?? new Map<string, Cell>()
    city.set(answer.need, need)
    const cell = need.get(answer.wording) ?? { counts: new Map<number, number>(), undecided: 0 }
    need.set(answer.wording, cell)
    if (answer.score === null) cell.undecided += 1
    else cell.counts.set(answer.score, (cell.counts.get(answer.score) ?? 0) + 1)
  }
  return cells
}

const decidedIn = (cell: Cell) => [...cell.counts.values()].reduce((sum, count) => sum + count, 0)
const sumIn = (cell: Cell) => [...cell.counts].reduce((sum, [score, count]) => sum + score * count, 0)

/** A wording with no decided answer drops out of its need; a need with none makes the city, and so the score, null. */
function needValue(wordings: Map<string, Cell> | undefined, rate: Rate): number | null {
  const rates = [...(wordings?.values() ?? [])].map(rate).filter((value) => value !== null)
  return mean(rates)
}

function cityValues(cells: Cells, needs: readonly string[], rate: Rate): Map<string, number | null> {
  return new Map([...cells].map(([city, byNeed]) => [city, mean(needs.map((need) => needValue(byNeed.get(need), rate)))]))
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The pooled share of each score across all the answers, with half a count per score so a share is never exactly 0
 * or 1. Each cell is pulled toward it with the weight of one answer.
 */
function pooledShares(cells: Cells, scores: readonly number[]): number[] {
  const all = [...cells.values()].flatMap((byNeed) => [...byNeed.values()].flatMap((wordings) => [...wordings.values()]))
  const count = (score: number) => all.reduce((sum, cell) => sum + (cell.counts.get(score) ?? 0), 0)
  const total = scores.reduce((sum, score) => sum + count(score), 0) + 0.5 * scores.length
  return scores.map((score) => (count(score) + 0.5) / total)
}

/**
 * One simulated repeat of a cell: as many answers as it really had, each drawn from the cell's own shares pulled
 * toward the pooled shares. Without the pull, a cell with no "yes" could never produce one and the range would be
 * falsely narrow (book C.3 on bootstrapping zeros). A Beta posterior per cell was tried first and rejected: with
 * three repeats per cell its ranges held the true score in only about 80 of 100 simulated studies.
 * shortcut: a smoothed parametric bootstrap, not the book's multilevel model (C.4); replace it when that is fitted.
 */
function resampledRate(scores: readonly number[], pooled: readonly number[], random: () => number): Rate {
  return (cell) => {
    const answers = decidedIn(cell)
    if (answers === 0) return null
    const shares = scores.map((score, index) => ((cell.counts.get(score) ?? 0) + pooled[index]) / (answers + 1))
    let sum = 0
    for (let answer = 0; answer < answers; answer += 1) {
      let left = random()
      let index = 0
      while (index < scores.length - 1 && left >= shares[index]) { left -= shares[index]; index += 1 }
      sum += scores[index]
    }
    return sum / answers
  }
}

function quantileRange(draws: readonly number[]): IndexRange {
  const sorted = [...draws].sort((a, b) => a - b)
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]
  return { low: round(at(0.025)), high: round(at(0.975)) }
}

type Simulation = { cells: Cells; needs: string[]; cityDraws: Map<string, number[]>; draws: number[] | null }

function simulate(answers: readonly IndexAnswer[], scores: readonly number[], seed: number): Simulation {
  const cells = toCells(answers)
  const needs = [...new Set(answers.map((answer) => answer.need))]
  const point = cityValues(cells, needs, (cell) => (decidedIn(cell) === 0 ? null : sumIn(cell) / decidedIn(cell)))
  const cityDraws = new Map([...point].filter(([, value]) => value !== null).map(([city]) => [city, [] as number[]]))
  const random = mulberry32(seed)
  const rate = resampledRate(scores, pooledShares(cells, scores), random)
  for (let draw = 0; draw < DRAWS; draw += 1) {
    for (const [city, value] of cityValues(cells, needs, rate)) cityDraws.get(city)?.push(value as number)
  }
  const complete = point.size > 0 && cityDraws.size === point.size
  const draws = complete
    ? Array.from({ length: DRAWS }, (_, draw) => mean([...cityDraws.values()].map((values) => values[draw])) as number)
    : null
  return { cells, needs, cityDraws, draws }
}

/** The simulated values of the score, for the range of a difference between two independently collected scores. */
export function indexDraws(answers: readonly IndexAnswer[], scores: readonly number[] = [1, 0], seed = 1): number[] | null {
  return simulate(answers, scores, seed).draws
}

/** 95% range of a minus b, for scores built from different answers. Use paired scores (-1/0/1) for the same answers. */
export function differenceRange(a: readonly number[] | null, b: readonly number[] | null): IndexRange | null {
  return a && b ? quantileRange(a.map((value, index) => value - b[index])) : null
}

function rounded(value: number | null): number | null {
  return value === null ? null : round(value)
}

export function estimateIndex(answers: readonly IndexAnswer[], scores: readonly number[] = [1, 0], seed = 1): IndexEstimate {
  const { cells, needs, cityDraws, draws } = simulate(answers, scores, seed)
  const high = Math.max(...scores)
  const low = Math.min(...scores)
  const decidedRate: Rate = (cell) => (decidedIn(cell) === 0 ? null : sumIn(cell) / decidedIn(cell))
  const boundRate = (fill: number): Rate => (cell) => {
    const total = decidedIn(cell) + cell.undecided
    return total === 0 ? null : (sumIn(cell) + fill * cell.undecided) / total
  }
  const overall = (rate: Rate) => rounded(mean([...cityValues(cells, needs, rate).values()]))
  const point = cityValues(cells, needs, decidedRate)
  const allCells = [...cells.values()].flatMap((byNeed) => [...byNeed.values()].flatMap((wordings) => [...wordings.values()]))
  return {
    value: rounded(mean([...point.values()])),
    range: draws ? quantileRange(draws) : null,
    decided: allCells.reduce((sum, cell) => sum + decidedIn(cell), 0),
    undecided: allCells.reduce((sum, cell) => sum + cell.undecided, 0),
    ifUndecidedHigh: overall(boundRate(high)),
    ifUndecidedLow: overall(boundRate(low)),
    missing: [...cells].flatMap(([city, byNeed]) =>
      needs.filter((need) => needValue(byNeed.get(need), decidedRate) === null).map((need) => `${city || "all"}/${need}`)),
    byCity: [...point].filter(([city]) => city !== NO_CITY).map(([city, value]) => ({
      city, value: rounded(value), range: cityDraws.has(city) ? quantileRange(cityDraws.get(city) as number[]) : null,
    })),
    byNeed: needs.map((need) => {
      const own = [...cells.values()].flatMap((byNeed) => [...(byNeed.get(need)?.values() ?? [])])
      return {
        need,
        value: rounded(mean([...cells.values()].map((byNeed) => needValue(byNeed.get(need), decidedRate)))),
        decided: own.reduce((sum, cell) => sum + decidedIn(cell), 0),
        undecided: own.reduce((sum, cell) => sum + cell.undecided, 0),
        sum: own.reduce((sum, cell) => sum + sumIn(cell), 0),
      }
    }),
  }
}
