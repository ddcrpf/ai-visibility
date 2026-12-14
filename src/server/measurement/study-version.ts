import type {
  FrozenTarget,
  MeasurementPlan,
  MeasurementQuestion,
  MeasurementTarget,
  UnavailableTarget,
} from "./contracts"
import { createMeasurementPlan } from "./planner"

export interface StudyQuestion extends MeasurementQuestion {
  /** The question ID identifies a wording; intentId groups equivalent buyer needs. */
  intentId: string
  kind: "discovery" | "recognition"
}

export interface StudyLimits {
  maxQuestions: number
  maxRepetitions: number
  maxTasks: number
}

export interface StudyVersion {
  readonly id: string
  readonly organizationId: string
  readonly brandId: string
  readonly panelVersion: string
  readonly methodVersion: string
  readonly market: string
  readonly language: string
  readonly repetitions: number
  /** Launch-list city ids; absent on study versions created before city geography. */
  readonly cities?: readonly string[]
  readonly questions: readonly Readonly<StudyQuestion>[]
  readonly targets: readonly Readonly<FrozenTarget>[]
  readonly unavailable: readonly Readonly<UnavailableTarget>[]
}

export interface StudyRunPlan extends MeasurementPlan {
  readonly study: StudyVersion
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function requiredString(input: Record<string, unknown>, field: string): string {
  const value = input[field]
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`)
  return value
}

function positiveInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${field} must be a positive integer`)
  }
  return value
}

function checkLimits(limits: StudyLimits, questionCount: number, repetitions: number): void {
  positiveInteger(limits.maxQuestions, "Question limit")
  positiveInteger(limits.maxRepetitions, "Repetition limit")
  positiveInteger(limits.maxTasks, "Task limit")
  if (questionCount > limits.maxQuestions) throw new Error("Question limit exceeded")
  if (repetitions > limits.maxRepetitions) throw new Error("Repetition limit exceeded")
}

function readQuestions(value: unknown): StudyQuestion[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("At least one question is required")
  const kinds = new Map<string, StudyQuestion["kind"]>()
  return value.map((question: unknown) => {
    if (!isRecord(question)) throw new Error("Invalid question")
    const intentId = requiredString(question, "intentId")
    const kind = question.kind
    if (kind !== "discovery" && kind !== "recognition") throw new Error("Invalid question kind")
    if (kinds.has(intentId) && kinds.get(intentId) !== kind) {
      throw new Error("An intent cannot mix question kinds")
    }
    kinds.set(intentId, kind)
    return {
      id: requiredString(question, "id"),
      text: requiredString(question, "text"),
      intentId,
      kind,
    }
  })
}

function readCities(value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error("Invalid cities")
  return [...value]
}

function readSelection(value: unknown): "all" | string[] {
  if (value === "all") return value
  if (!Array.isArray(value) || value.length === 0) throw new Error("At least one target is required")
  return value.map((key: unknown) => {
    if (typeof key !== "string" || !key.trim()) throw new Error("Invalid target key")
    return key
  })
}

/** Only used on freshly constructed plain data, never on caller-owned objects. */
function freeze<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) {
    if (typeof child === "object" && child !== null) freeze(child)
  }
  return Object.freeze(value)
}

/** Validate and detach a panel before persistence. This does not authorize or save it. */
export function createStudyVersion(
  input: unknown,
  registry: readonly MeasurementTarget[],
  limits: StudyLimits,
): StudyVersion {
  if (!isRecord(input)) throw new Error("Invalid study version")
  const id = requiredString(input, "id")
  const organizationId = requiredString(input, "organizationId")
  const brandId = requiredString(input, "brandId")
  const panelVersion = requiredString(input, "panelVersion")
  const methodVersion = requiredString(input, "methodVersion")
  const market = requiredString(input, "market")
  const language = requiredString(input, "language")
  const repetitions = positiveInteger(input.repetitions, "Repetitions")
  const questionCount = Array.isArray(input.questions) ? input.questions.length : 0
  checkLimits(limits, questionCount, repetitions)
  const questions = readQuestions(input.questions)
  const cities = readCities(input.cities)
  const plan = createMeasurementPlan({
    runId: id,
    organizationId,
    studyVersionId: id,
    market,
    language,
    targetSelection: readSelection(input.targetSelection),
    questions,
    repetitions,
    maxTasks: limits.maxTasks,
    ...(cities ? { cities } : {}),
  }, registry)
  if (plan.targets.length === 0) throw new Error("No eligible targets")

  return freeze({
    id,
    organizationId,
    brandId,
    panelVersion,
    methodVersion,
    market,
    language,
    repetitions,
    ...(cities ? { cities } : {}),
    questions,
    targets: plan.targets,
    unavailable: plan.unavailable,
  })
}

/** organizationId and limits must come from the trusted server context, not the browser. */
export function planStudyRun(
  study: StudyVersion,
  request: { runId: string; organizationId: string },
  limits: StudyLimits,
): Readonly<StudyRunPlan> {
  if (request.organizationId !== study.organizationId) throw new Error("Study organization mismatch")
  checkLimits(limits, study.questions.length, study.repetitions)
  const plan = createMeasurementPlan({
    runId: request.runId,
    organizationId: study.organizationId,
    studyVersionId: study.id,
    market: study.market,
    language: study.language,
    targetSelection: "all",
    questions: study.questions,
    repetitions: study.repetitions,
    maxTasks: limits.maxTasks,
    ...(study.cities ? { cities: study.cities } : {}),
  }, study.targets)

  // Rehydrate a detached snapshot so no caller-owned data is frozen as a side effect.
  const snapshot = structuredClone(study)
  return freeze({ ...plan, unavailable: snapshot.unavailable, study: snapshot })
}
