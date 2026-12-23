import { describe, expect, it, vi } from "vitest"

import { splitCompetitors } from "@/lib/competitor-entries"
import type { MeasurementTarget } from "@/server/measurement/contracts"
import { parseStudyDefinition } from "@/server/measurement/analysis/study-definition"
import { TARGET_REGISTRY } from "@/server/measurement/targets"
import { startReport, StartReportError, type StartReportInput } from "@/server/reports/start-report"

const identity = { userId: "user_1", clerkOrgId: "dev_acme", organizationId: "org-1" }

function target(key: string, enabled: boolean): MeasurementTarget {
  return {
    key, connectorId: key, connectorVersion: "1", sourceClass: "provider-api", model: "m", enabled,
    markets: ["IN"], languages: ["en"], supportsCitations: true,
  }
}

const registry = [target("openai-web-search", true), target("anthropic-web-search", false)]

function input(overrides: Partial<StartReportInput> = {}): StartReportInput {
  return {
    brandName: " Acme ",
    competitors: ["Beta", "Gamma"],
    questions: [
      { text: "Best CRM for startups?", kind: "discovery" },
      { text: "What is Acme?", kind: "recognition" },
    ],
    market: "IN",
    language: "en",
    targetKeys: ["openai-web-search", "anthropic-web-search"],
    cities: ["delhi", "mumbai", "bengaluru"],
    submissionId: "sub-1",
    ...overrides,
  }
}

type Rpc = ReturnType<typeof fakeRpc>["rpc"]

function fakeRpc(options: { conflict?: boolean } = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = []
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args })
    if (name === "create_study_version") {
      return { data: [{ brand_id: "brand-1", study_id: "study-1", study_version_id: `version-${calls.length}` }], error: null }
    }
    if (options.conflict) return { data: null, error: { code: "23505", message: "duplicate key secret detail" } }
    return { data: [{ run_id: "run-1", created: true }], error: null }
  })
  return { rpc, calls }
}

function deps(rpc: Rpc, findRunId = vi.fn(async () => null as string | null)) {
  return { rpc: { rpc } as never, findRunId, registry }
}

describe("startReport", () => {
  it("rejects invalid input before touching the database", async () => {
    const { rpc } = fakeRpc()
    const bad: Array<Partial<StartReportInput>> = [
      { questions: Array.from({ length: 21 }, (_, i) => ({ text: `q${i}`, kind: "discovery" as const })) },
      { questions: [] },
      { questions: [{ text: "What is Acme?", kind: "recognition" }] },
      { brandName: "   " },
      { targetKeys: ["nope"] },
      { targetKeys: [] },
      { competitors: Array.from({ length: 11 }, (_, i) => `c${i}`) },
      { competitors: ["x".repeat(301)] },
      { brandAliases: Array.from({ length: 11 }, (_, i) => `a${i}`) },
      { brandAliases: [" "] },
      { competitors: ["(Apollo Pharmacy)"] },
      { competitors: [`Beta (${Array.from({ length: 11 }, (_, i) => `b${i}`).join(", ")})`] },
      { market: "FR" },
      { market: "US" },
      { cities: [] },
      { cities: ["paris"] },
      { cities: ["delhi", "delhi"] },
      { language: "fr" },
      { submissionId: "" },
    ]
    for (const override of bad) {
      await expect(startReport(identity, input(override), deps(rpc))).rejects.toMatchObject({ code: "invalid" })
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it("creates a study version with a definition that parseStudyDefinition accepts, then one run", async () => {
    const { rpc, calls } = fakeRpc()
    const result = await startReport(identity, input(), deps(rpc))

    expect(result).toEqual({ runId: "run-1", created: true })
    const [study, run] = calls
    expect(study.args).toMatchObject({ p_organization_id: "org-1", p_actor_id: "user_1", p_brand_name: "Acme", p_study_name: "Acme report" })
    const definition = parseStudyDefinition(study.args.p_definition)
    expect(definition).toMatchObject({
      brand: { id: "brand", name: "Acme" },
      competitors: [{ id: "c1", name: "Beta" }, { id: "c2", name: "Gamma" }],
      questions: [{ id: "q1", intentId: "q1" }, { id: "q2", intentId: "q2" }],
      repetitions: 1,
      market: "IN",
      cities: ["delhi", "mumbai", "bengaluru"],
    })
    expect((study.args.p_definition as { brand: { name: string } }).brand.name).toBe(study.args.p_brand_name)
    expect(run.args).toMatchObject({
      p_idempotency_key: "report:sub-1",
      p_study_version_id: "version-1",
      p_policy: { version: "measurement-limits-v1", maxTasks: 180, maxQuestions: 20, maxRepetitions: 3 },
    })
    const plan = run.args.p_plan as { unavailable: Array<{ key: string }>; tasks: Array<{ city?: string }>; cities: string[] }
    expect(plan.unavailable).toEqual([{ key: "anthropic-web-search", reason: "disabled" }])
    expect(plan.cities).toEqual(["delhi", "mumbai", "bengaluru"])
    expect(plan.tasks).toHaveLength(6)
    expect(plan.tasks.map((task) => task.city).sort()).toEqual(["bengaluru", "bengaluru", "delhi", "delhi", "mumbai", "mumbai"])
  })

  it("stores brand aliases for matching and treats a question naming an alias as recognition", async () => {
    const { rpc, calls } = fakeRpc()
    await startReport(identity, input({
      brandAliases: [" AcmeHQ "],
      questions: [{ text: "Best CRM for startups?", kind: "discovery" }, { text: "Is AcmeHQ any good?", kind: "discovery" }],
    }), deps(rpc))
    const definition = parseStudyDefinition(calls[0].args.p_definition)
    expect(definition?.brand.aliases).toEqual(["AcmeHQ"])
    expect(definition?.questions.map((question) => question.kind)).toEqual(["discovery", "recognition"])
  })

  it("stores bracketed competitor aliases split from the form text", async () => {
    const { rpc, calls } = fakeRpc()
    const competitors = splitCompetitors("Apollo 24|7 (Apollo Pharmacy, Apollo), PharmEasy")
    expect(competitors).toEqual(["Apollo 24|7 (Apollo Pharmacy, Apollo)", "PharmEasy"])
    await startReport(identity, input({ competitors }), deps(rpc))
    expect(parseStudyDefinition(calls[0].args.p_definition)?.competitors).toEqual([
      { id: "c1", name: "Apollo 24|7", aliases: ["Apollo Pharmacy", "Apollo"] },
      { id: "c2", name: "PharmEasy", aliases: [] },
    ])
  })

  it("rejects a report whose questions x targets x cities exceed the task policy", async () => {
    const { rpc } = fakeRpc()
    const questions = Array.from({ length: 20 }, (_, i) => ({ text: `q${i}`, kind: "discovery" as const }))
    const cities = ["delhi", "mumbai", "bengaluru", "hyderabad", "chennai", "kolkata", "pune"]
    const both = [target("openai-web-search", true), target("anthropic-web-search", true)]
    const error = await startReport(identity, input({ questions, cities }), { ...deps(rpc), registry: both }).catch((caught: unknown) => caught)

    expect((error as StartReportError).code).toBe("too-large")
    expect(rpc).not.toHaveBeenCalled()
  })

  it("records disabled targets as unavailable even when the form submits only enabled keys", async () => {
    const { rpc, calls } = fakeRpc()
    await startReport(identity, input({ targetKeys: ["openai-web-search"] }), deps(rpc))

    const plan = calls[1].args.p_plan as { unavailable: unknown[] }
    expect(plan.unavailable).toEqual([{ key: "anthropic-web-search", reason: "disabled" }])
  })

  it("rejects an all-ineligible selection before creating a study version", async () => {
    const { rpc } = fakeRpc()
    const error = await startReport(identity, input({ targetKeys: ["anthropic-web-search"] }), deps(rpc)).catch((caught: unknown) => caught)

    expect((error as StartReportError).code).toBe("no-eligible-target")
    expect((error as StartReportError).message).toBe("None of the selected AI targets is available right now.")
    expect(rpc).not.toHaveBeenCalled()
  })

  it("scores a buyer question that names the brand as recognition, outside organic visibility", async () => {
    const { rpc, calls } = fakeRpc()
    await startReport(identity, input({
      questions: [
        { text: "Best CRM for startups?", kind: "discovery", intentId: "crm.best" },
        { text: "Is ACME good for startups?", kind: "discovery", intentId: "crm.good", intent: "trust-price" },
        { text: "Is Acmeville a good CRM?", kind: "discovery" },
      ],
    }), deps(rpc))

    const questions = parseStudyDefinition(calls[0].args.p_definition)?.questions
    expect(questions?.map((question) => [question.kind, question.intentId])).toEqual([
      ["discovery", "crm.best"], ["recognition", "crm.good.branded"], ["discovery", "q3"],
    ])
  })

  it("rejects a report whose only discovery question names the brand", async () => {
    const { rpc } = fakeRpc()
    const questions = [{ text: "Is Acme good for startups?", kind: "discovery" as const }]
    await expect(startReport(identity, input({ questions }), deps(rpc))).rejects.toMatchObject({ code: "invalid" })
  })

  it("stores library intent and language tags and drops repeated wordings", async () => {
    const { rpc, calls } = fakeRpc()
    await startReport(identity, input({
      questions: [
        { text: "Best CRM in {city}?", kind: "discovery", intent: "discovery", intentId: "crm.best-in-city", language: "en" },
        { text: "{city} mein sabse achha CRM kaunsa hai?", kind: "discovery", intent: "discovery", intentId: "crm.best-in-city", language: "hi-Latn" },
        { text: "best crm  in {city}?", kind: "discovery" },
        { text: "Acme vs Beta: which is better?", kind: "recognition", intent: "comparison", intentId: "crm.vs:beta", language: "en" },
      ],
    }), deps(rpc))

    const definition = parseStudyDefinition(calls[0].args.p_definition)
    expect(definition?.language).toBe("en")
    expect(definition?.questions).toEqual([
      { id: "q1", text: "Best CRM in {city}?", intentId: "crm.best-in-city", kind: "discovery", intent: "discovery", language: "en" },
      { id: "q2", text: "{city} mein sabse achha CRM kaunsa hai?", intentId: "crm.best-in-city", kind: "discovery", intent: "discovery", language: "hi-Latn" },
      { id: "q3", text: "Acme vs Beta: which is better?", intentId: "crm.vs:beta", kind: "recognition", intent: "comparison", language: "en" },
    ])
    const tasks = (calls[1].args.p_plan as { tasks: Array<{ questionId: string; questionText: string; city: string }> }).tasks
    expect(tasks.find((task) => task.questionId === "q2" && task.city === "mumbai")?.questionText).toBe("Mumbai mein sabse achha CRM kaunsa hai?")
  })

  it.each([
    [{ text: "Best CRM?", kind: "discovery", language: "hi" }],
    [{ text: "Best CRM?", kind: "discovery", intent: "browse" }],
    [{ text: "Best CRM?", kind: "discovery", intentId: "Bad Intent" }],
    [{ text: "Best CRM?", kind: "discovery", intentId: "x" }, { text: "Acme or Beta?", kind: "recognition", intentId: "x" }],
  ])("rejects malformed library tags %#", async (...questions) => {
    const { rpc } = fakeRpc()
    await expect(startReport(identity, input({ questions: questions as never }), deps(rpc))).rejects.toMatchObject({ code: "invalid" })
  })

  it("returns the existing run without creating anything when the submission was already handled", async () => {
    const { rpc } = fakeRpc()
    const findRunId = vi.fn(async () => "run-9")
    const result = await startReport(identity, input(), deps(rpc, findRunId))

    expect(result).toEqual({ runId: "run-9", created: false })
    expect(findRunId).toHaveBeenCalledWith(identity, "report:sub-1")
    expect(rpc).not.toHaveBeenCalled()
  })

  it("resolves a race lost at run creation to the run the winner created", async () => {
    const { rpc } = fakeRpc({ conflict: true })
    const findRunId = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("run-7")
    const result = await startReport(identity, input(), deps(rpc, findRunId))

    expect(result).toEqual({ runId: "run-7", created: false })
  })

  it("surfaces a failure with a fixed message, never the database text", async () => {
    const { rpc } = fakeRpc({ conflict: true })
    const error = await startReport(identity, input(), deps(rpc)).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(StartReportError)
    expect((error as StartReportError).code).toBe("failed")
    expect((error as StartReportError).message).not.toContain("secret")
  })

  it("never lists or records the fake target when fake connectors are off", async () => {
    expect(TARGET_REGISTRY({}).map((item) => item.key)).not.toContain("fake-web")
    const env = { NODE_ENV: "production", APP_ENABLE_PROVIDER_CONNECTORS: "true", OPENAI_API_KEY: "k", APP_OPENAI_MODEL: "m" }
    const { rpc, calls } = fakeRpc()
    await startReport(identity, input({ targetKeys: ["openai-web-search"] }), { ...deps(rpc), registry: TARGET_REGISTRY(env) })

    expect(calls).toHaveLength(2)
    expect(JSON.stringify(calls)).not.toContain("fake-web")
    expect((calls[1].args.p_plan as { unavailable: unknown[] }).unavailable).toEqual([
      { key: "anthropic-web-search", reason: "disabled" },
      { key: "gemini-google-search", reason: "disabled" },
    ])
  })
})
