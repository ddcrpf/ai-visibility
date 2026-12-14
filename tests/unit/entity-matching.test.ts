import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import {
  EXTRACTION_VERSION,
  findMentions,
  type EntitySpec,
} from "../../src/server/measurement/analysis/entities"

type GoldCase = { text: string; entities: EntitySpec[]; expected: string[] }

const goldPath = join(process.cwd(), "tests/fixtures/gold/entity-gold.json")
const gold = JSON.parse(readFileSync(goldPath, "utf8")) as GoldCase[]

const spec = (id: string, name: string, aliases: string[] = []): EntitySpec => ({
  id,
  name,
  aliases,
})

describe("findMentions", () => {
  it("exposes the extraction version", () => {
    expect(EXTRACTION_VERSION).toBe("entities-v2")
  })

  it("keeps the longest alias on overlap and drops the consumed match", () => {
    const text = "Ola Electric is new."
    const entities = [spec("a", "Ola Electric"), spec("b", "Ola")]
    expect(findMentions(text, entities)).toEqual([
      { entityId: "a", firstIndex: 0, count: 1 },
    ])
  })

  it("breaks equal-length ties in favour of the earlier-listed entity", () => {
    const entities = [spec("first", "Mango"), spec("second", "mango")]
    expect(findMentions("I like Mango.", entities)).toEqual([
      { entityId: "first", firstIndex: 7, count: 1 },
    ])
  })

  it("counts non-overlapping occurrences and sorts by first index", () => {
    const entities = [spec("b", "Beta"), spec("a", "Alpha")]
    expect(findMentions("Alpha then Beta, beta, ALPHA and beta.", entities)).toEqual([
      { entityId: "a", firstIndex: 0, count: 2 },
      { entityId: "b", firstIndex: 11, count: 3 },
    ])
  })

  it("counts the shorter entity where the longer alias does not apply", () => {
    const entities = [spec("a", "Ola Electric"), spec("b", "Ola")]
    expect(findMentions("Ola Electric and Ola.", entities)).toEqual([
      { entityId: "a", firstIndex: 0, count: 1 },
      { entityId: "b", firstIndex: 17, count: 1 },
    ])
  })

  it("trims names and ignores empty aliases", () => {
    const entities = [spec("x", "  Notion  ", ["", "   "])]
    expect(findMentions("Notion rocks", entities)).toEqual([
      { entityId: "x", firstIndex: 0, count: 1 },
    ])
  })

  it("escapes regex metacharacters in names", () => {
    expect(findMentions("C++ and C", [spec("c", "C++")])).toEqual([
      { entityId: "c", firstIndex: 0, count: 1 },
    ])
    expect(findMentions("anything", [spec("d", ".*")])).toEqual([])
  })

  it("does not match a Hindi brand inside a longer Hindi word", () => {
    expect(findMentions("ज़ोमैटोवाला आया", [spec("z", "ज़ोमैटो")])).toEqual([])
  })

  it("returns nothing for empty text", () => {
    expect(findMentions("", [spec("a", "Apple")])).toEqual([])
  })
})

describe("entity gold set", () => {
  it("has at least 30 labelled cases", () => {
    expect(gold.length).toBeGreaterThanOrEqual(30)
  })

  it("meets precision 1.0 and recall >= 0.95", () => {
    let truePositives = 0
    let falsePositives = 0
    let falseNegatives = 0
    const failures: string[] = []

    gold.forEach((testCase, index) => {
      const found = new Set(
        findMentions(testCase.text, testCase.entities).map((m) => m.entityId),
      )
      const expected = new Set(testCase.expected)
      const missed = [...expected].filter((id) => !found.has(id))
      const extra = [...found].filter((id) => !expected.has(id))
      truePositives += expected.size - missed.length
      falseNegatives += missed.length
      falsePositives += extra.length
      if (missed.length || extra.length) {
        failures.push(
          `case ${index} ${JSON.stringify(testCase.text)} missed=[${missed}] extra=[${extra}]`,
        )
      }
    })

    const precision = truePositives / Math.max(1, truePositives + falsePositives)
    const recall = truePositives / Math.max(1, truePositives + falseNegatives)
    const message = `precision=${precision} recall=${recall}\n${failures.join("\n")}`
    expect(precision, message).toBe(1)
    expect(recall, message).toBeGreaterThanOrEqual(0.95)
  })
})
