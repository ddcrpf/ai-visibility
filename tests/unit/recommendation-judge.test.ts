import { describe, expect, it, vi } from "vitest"

import { judgeAnswer, lenientOutcome, parseLabels, strictOutcome } from "@/server/measurement/analysis/recommendation-judge"

const entities = [
  { id: "acme", name: "Acme", aliases: ["Acme Glow"] },
  { id: "lumen", name: "Lumen", aliases: [] },
]
const answer = "For oily skin, Acme's 15% vitamin C serum is a good option. Avoid Lumen if you have sensitive skin."

function reply(output: unknown, stopReason = "end_turn") {
  return { stop_reason: stopReason, content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(output) }] }
}

const entity = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, named: true, recommended: "yes", condition: "fits", top_pick: false, warning: false, paid: false, evidence: "", ...overrides,
})

describe("parseLabels", () => {
  it("keeps a recommendation and a warning as separate labels", () => {
    const labels = parseLabels(reply({
      answer_type: "answer",
      entities: [
        entity("acme", { evidence: "Acme's 15% vitamin C serum is a good option" }),
        entity("lumen", { recommended: "no", warning: true, evidence: "Avoid Lumen if you have sensitive skin" }),
      ],
      others_recommended: ["Harbor"],
    }), answer, entities, "judge-x")
    expect(labels).toMatchObject({ labelsVersion: "labels-v2", model: "judge-x", answerType: "answer", othersRecommended: ["Harbor"] })
    expect(labels.entities.map((label) => [label.id, label.recommended, label.warning])).toEqual([
      ["acme", "yes", false], ["lumen", "no", true],
    ])
  })

  it("accepts a quote that dropped the answer's markdown emphasis", () => {
    const bold = "1. **Acme 15% Vitamin C Serum** - a solid pick."
    const labels = parseLabels(reply({
      answer_type: "answer",
      entities: [entity("acme", { evidence: "Acme 15% Vitamin C Serum - a solid pick." }), entity("lumen", { named: false, recommended: "no" })],
      others_recommended: [],
    }), bold, entities, "judge-x")
    expect(labels.entities[0].recommended).toBe("yes")
  })

  it("downgrades a label whose quote is not in the answer to unclear", () => {
    const labels = parseLabels(reply({
      answer_type: "answer",
      entities: [entity("acme", { top_pick: true, evidence: "Acme is the best brand in India" }), entity("lumen", { recommended: "no" })],
      others_recommended: [],
    }), answer, entities, "judge-x")
    expect(labels.entities[0]).toMatchObject({ recommended: "unclear", topPick: false })
  })

  it("never counts a recommendation in a clarification or refusal", () => {
    const labels = parseLabels(reply({
      answer_type: "clarification", entities: [entity("acme"), entity("lumen")], others_recommended: [],
    }), "Could you tell me your skin type first?", entities, "judge-x")
    expect(labels.entities.map((label) => label.recommended)).toEqual(["no", "no"])
  })

  it("keeps condition fit as its own field and counts only a fitting recommendation in the headline", () => {
    const labels = parseLabels(reply({
      answer_type: "answer",
      entities: [entity("acme", { condition: "extra-condition" }), entity("lumen", { recommended: "no", condition: "fits" })],
      others_recommended: [],
    }), answer, entities, "judge-x")
    expect(labels.entities.map((label) => label.condition)).toEqual(["extra-condition", "n/a"])
    expect([strictOutcome(labels.entities[0]), lenientOutcome(labels.entities[0])]).toEqual(["no", "yes"])
    expect(strictOutcome({ recommended: "yes", condition: "fits" })).toBe("yes")
    expect(strictOutcome({ recommended: "yes", condition: "contradicted" })).toBe("no")
    expect(lenientOutcome({ recommended: "yes", condition: "contradicted" })).toBe("no")
    expect(strictOutcome({ recommended: "yes", condition: "unclear" })).toBe("unclear")
    expect(strictOutcome({ recommended: "unclear", condition: "n/a" })).toBe("unclear")
    expect(strictOutcome({ recommended: "yes", condition: "fits", paid: true })).toBe("no")
    expect(strictOutcome({ recommended: "yes" })).toBe("yes")
  })

  it("rejects output that misses a brand, invents one, or was cut off", () => {
    const one = { answer_type: "answer", entities: [entity("acme")], others_recommended: [] }
    expect(() => parseLabels(reply(one), answer, entities, "m")).toThrow("do not match")
    const wrong = { ...one, entities: [entity("acme"), entity("someone-else")] }
    expect(() => parseLabels(reply(wrong), answer, entities, "m")).toThrow("do not match")
    expect(() => parseLabels(reply(one, "max_tokens"), answer, entities, "m")).toThrow("max_tokens")
  })
})

describe("judgeAnswer", () => {
  it("sends the answer as data with a strict schema and does not say which brand is the customer", async () => {
    const output = { answer_type: "answer", entities: [entity("acme", { evidence: "" }), entity("lumen", { recommended: "no" })], others_recommended: [] }
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(reply(output)), { status: 200 }))
    const result = await judgeAnswer({ apiKey: "test-key-not-real", fetchImpl }, "Best vitamin C serum?", answer, entities, "Face serum; no budget stated.")
    const body = JSON.parse(fetchImpl.mock.calls[0][1]?.body as string)
    expect(body.model).toBe("claude-haiku-5-5")
    expect(body.max_tokens).toBe(4000)
    expect(body.output_config.effort).toBe("low")
    expect(body.output_config.format.type).toBe("json_schema")
    expect(body.messages[0].content).toContain("<answer>")
    expect(body.messages[0].content).toContain("<buyer_need>\nFace serum; no budget stated.")
    expect(JSON.stringify(body)).not.toMatch(/customer|our brand|client/i)
    expect(result.labels.entities).toHaveLength(2)
    expect(result.usage).toEqual({ inputTokens: 20_000, outputTokens: 4000 })
  })
})
