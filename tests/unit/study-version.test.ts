import { describe, expect, it } from "vitest"

import type { MeasurementTarget } from "@/server/measurement/contracts"
import { createStudyVersion, planStudyRun } from "@/server/measurement/study-version"

const limits = { maxQuestions: 10, maxRepetitions: 3, maxTasks: 20 }

function registry(): MeasurementTarget[] {
  return [{
    key: "openai-web-search",
    connectorId: "openai-responses",
    connectorVersion: "1",
    sourceClass: "provider-api",
    model: "test-model",
    enabled: true,
    markets: ["US"],
    languages: ["en"],
    supportsCitations: true,
  }]
}

function draft() {
  return {
    id: "study-v1",
    organizationId: "org-a",
    brandId: "brand-a",
    panelVersion: "panel-1",
    methodVersion: "recommendation-v1",
    market: "US",
    language: "en",
    targetSelection: ["openai-web-search", "missing-target"],
    repetitions: 2,
    questions: [
      { id: "wording-1", intentId: "intent-1", kind: "discovery", text: "Which tools help a small team?" },
      { id: "wording-2", intentId: "intent-1", kind: "discovery", text: "What tools suit small teams?" },
      { id: "recognition-1", intentId: "recognition", kind: "recognition", text: "What does Brand A offer?" },
    ],
  }
}

describe("versioned measurement studies", () => {
  it("plans deterministic work with the exact versioned scope and unavailable targets", () => {
    const study = createStudyVersion(draft(), registry(), limits)
    const request = { runId: "run-1", organizationId: "org-a" }
    const plan = planStudyRun(study, request, limits)

    expect(plan).toEqual(planStudyRun(study, request, limits))
    expect(plan.studyVersionId).toBe("study-v1")
    expect(plan.study).toMatchObject({ brandId: "brand-a", panelVersion: "panel-1", methodVersion: "recommendation-v1" })
    expect(plan.study.questions[0]).toMatchObject({ intentId: "intent-1", kind: "discovery" })
    expect(plan.study.questions[2].kind).toBe("recognition")
    expect(plan.tasks).toHaveLength(6)
    expect(plan.unavailable).toEqual([{ key: "missing-target", reason: "unknown-target" }])
  })

  it("detaches the study from later draft and provider-registry changes", () => {
    const input = draft()
    const targets = registry()
    const study = createStudyVersion(input, targets, limits)
    input.questions[0].text = "Changed question"
    input.targetSelection.push("new-target")
    targets[0].connectorVersion = "2"
    Reflect.set(targets[0].markets, 1, "IN")
    targets.push({ ...targets[0], key: "new-target" })

    const plan = planStudyRun(study, { runId: "run-1", organizationId: "org-a" }, limits)
    expect(plan.tasks[0].questionText).toBe("Which tools help a small team?")
    expect(plan.targets).toHaveLength(1)
    expect(plan.targets[0].connectorVersion).toBe("1")
    expect(plan.targets[0].markets).toEqual(["US"])
  })

  it("freezes nested study and plan data rather than only their outer objects", () => {
    const study = createStudyVersion(draft(), registry(), limits)
    const plan = planStudyRun(study, { runId: "run-1", organizationId: "org-a" }, limits)
    for (const value of [study, study.questions, study.questions[0], study.targets, study.targets[0], study.targets[0].markets, study.unavailable[0], plan, plan.tasks, plan.tasks[0]]) {
      expect(Object.isFrozen(value)).toBe(true)
    }
    expect(() => Reflect.set(study.questions[0], "text", "changed")).not.toThrow()
    expect(study.questions[0].text).toBe("Which tools help a small team?")
  })

  it("rejects an organization mismatch before planning tasks", () => {
    const study = createStudyVersion(draft(), registry(), limits)
    expect(() => planStudyRun(study, { runId: "run-1", organizationId: "org-b" }, limits)).toThrow("Study organization mismatch")
  })

  it.each(["id", "organizationId", "brandId", "panelVersion", "methodVersion", "market", "language"])("requires a nonempty %s", (field) => {
    expect(() => createStudyVersion({ ...draft(), [field]: " " }, registry(), limits)).toThrow()
  })

  it.each([null, [], {}, { ...draft(), questions: null }, { ...draft(), targetSelection: 4 }])("rejects malformed runtime input", (input) => {
    expect(() => createStudyVersion(input, registry(), limits)).toThrow()
  })

  it("rejects absent intent identity, unknown question kinds and duplicate wording IDs", () => {
    const question = draft().questions[0]
    for (const questions of [
      [{ ...question, intentId: "" }],
      [{ ...question, kind: "unknown" }],
      [question, { ...question, text: "Another wording with the same ID" }],
    ]) {
      expect(() => createStudyVersion({ ...draft(), questions }, registry(), limits)).toThrow()
    }
  })

  it("keeps recognition probes out of discovery intents", () => {
    const input = draft()
    input.questions[2].intentId = "intent-1"
    expect(() => createStudyVersion(input, registry(), limits)).toThrow("An intent cannot mix question kinds")
  })

  it("uses trusted question/repetition/task ceilings, not extra input fields", () => {
    expect(() => createStudyVersion({ ...draft(), maxTasks: 1000 }, registry(), { ...limits, maxTasks: 5 })).toThrow("Task limit exceeded")
    expect(() => createStudyVersion(draft(), registry(), { ...limits, maxQuestions: 2 })).toThrow()
    expect(() => createStudyVersion(draft(), registry(), { ...limits, maxRepetitions: 1 })).toThrow()
    expect(() => createStudyVersion(draft(), registry(), { ...limits, maxTasks: 0 })).toThrow()
    const study = createStudyVersion(draft(), registry(), limits)
    expect(() => planStudyRun(study, { runId: "run-1", organizationId: "org-a" }, { ...limits, maxTasks: 5 })).toThrow("Task limit exceeded")
  })

  it("refuses a baseline with no eligible targets and resolves all once", () => {
    expect(() => createStudyVersion({ ...draft(), language: "hi" }, registry(), limits)).toThrow("No eligible targets")
    const study = createStudyVersion({ ...draft(), targetSelection: "all" }, registry(), limits)
    expect(study.targets.map((target) => target.key)).toEqual(["openai-web-search"])
  })
})
