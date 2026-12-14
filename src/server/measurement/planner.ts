import { CITY_PLACEHOLDER } from "../../lib/question-library/types"
import { cityById, INDIA_MARKET, isValidCitySelection } from "./cities"
import type { MeasurementPlan, MeasurementQuestion, MeasurementTarget, MeasurementTask, PlanRequest } from "./contracts"
import { resolveTargets } from "./registry"

function requirePositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`)
}

function validateQuestions(questions: readonly MeasurementQuestion[]): void {
  if (questions.length === 0) throw new Error("At least one question is required")
  const ids = new Set<string>()
  for (const question of questions) {
    if (!question.id.trim() || !question.text.trim()) throw new Error("Question ID and text are required")
    if (ids.has(question.id)) throw new Error("Question IDs must be unique")
    ids.add(question.id)
  }
}

/** Cities are optional (older plans have none); when given they must be valid launch-list ids in market IN. */
function validateCities(request: PlanRequest): readonly (string | undefined)[] {
  if (request.cities === undefined) {
    if (request.questions.some((question) => question.text.includes(CITY_PLACEHOLDER))) {
      throw new Error("A question with {city} needs a city selection")
    }
    return [undefined]
  }
  if (!isValidCitySelection(request.cities)) throw new Error("Choose 1 to 7 distinct launch cities")
  if (request.market !== INDIA_MARKET) throw new Error("Cities are only supported in market IN")
  return request.cities
}

/** Local questions keep {city} in their stored text; each task asks with its own city's name. */
function questionTextFor(text: string, city?: string): string {
  const name = city === undefined ? undefined : cityById(city)?.name
  return name === undefined ? text : text.replaceAll(CITY_PLACEHOLDER, name)
}

function buildTask(runId: string, targetKey: string, question: MeasurementQuestion, repetition: number, city?: string): MeasurementTask {
  const identity = [runId, targetKey, question.id, repetition]
  return {
    key: JSON.stringify(city === undefined ? identity : [...identity, city]),
    targetKey,
    questionId: question.id,
    questionText: questionTextFor(question.text, city),
    repetition,
    ...(city === undefined ? {} : { city }),
  }
}

export function createMeasurementPlan(
  request: PlanRequest,
  registry: readonly MeasurementTarget[],
): MeasurementPlan {
  if (!request.runId.trim() || !request.organizationId.trim() || !request.studyVersionId.trim()) {
    throw new Error("Run, organization, and study version IDs are required")
  }
  if (!request.market.trim() || !request.language.trim()) throw new Error("Market and language are required")
  if (request.targetSelection !== "all" && request.targetSelection.length === 0) {
    throw new Error("At least one target is required")
  }
  requirePositiveInteger(request.repetitions, "Repetitions")
  requirePositiveInteger(request.maxTasks, "Task limit")
  validateQuestions(request.questions)
  const cities = validateCities(request)

  const { targets, unavailable } = resolveTargets(
    request.targetSelection,
    registry,
    request.market,
    request.language,
  )
  if (request.targetSelection === "all" && targets.length === 0) {
    throw new Error("No eligible targets")
  }
  const taskCount = targets.length * request.questions.length * cities.length * request.repetitions
  if (!Number.isSafeInteger(taskCount) || taskCount > request.maxTasks) {
    throw new Error("Task limit exceeded")
  }

  const tasks = targets.flatMap((target) =>
    request.questions.flatMap((question) =>
      cities.flatMap((city) =>
        Array.from({ length: request.repetitions }, (_, index) => buildTask(request.runId, target.key, question, index + 1, city)),
      ),
    ),
  )

  return {
    runId: request.runId,
    organizationId: request.organizationId,
    studyVersionId: request.studyVersionId,
    market: request.market,
    language: request.language,
    targets,
    unavailable,
    tasks,
    ...(request.cities === undefined ? {} : { cities: [...request.cities] }),
  }
}
