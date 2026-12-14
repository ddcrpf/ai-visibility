import { ConnectorFailure } from "../connector-error"

export interface JsonResponse {
  status: number
  headers: Headers
  json: unknown
}

export function failureForStatus(status: number): ConnectorFailure | Error {
  if (status === 401) return new ConnectorFailure("authentication")
  if (status === 403) return new ConnectorFailure("policy-denied")
  if (status === 408 || status === 504) return new ConnectorFailure("timeout")
  if (status === 429 || status === 529) return new ConnectorFailure("rate-limited")
  return new Error(`provider responded with status ${status}`)
}

function isAbort(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError"
}

type PostInit = { headers: Record<string, string>; body: unknown; timeoutMs: number }
type JsonRequest = { method: "GET" | "POST"; headers: Record<string, string>; body?: unknown; timeoutMs: number }

async function readJson(response: Response, signal: AbortSignal): Promise<unknown> {
  try {
    return await response.json()
  } catch (error) {
    if (signal.aborted || isAbort(error)) throw new ConnectorFailure("timeout")
    throw new Error("provider returned a non-JSON body")
  }
}

async function exchange(fetchImpl: typeof fetch, url: string, init: JsonRequest, signal: AbortSignal): Promise<JsonResponse> {
  let response: Response
  try {
    response = await fetchImpl(url, init.method === "POST"
      ? { method: "POST", headers: { "content-type": "application/json", ...init.headers }, body: JSON.stringify(init.body), signal }
      : { method: "GET", headers: init.headers, signal })
  } catch (error) {
    if (isAbort(error)) throw new ConnectorFailure("timeout")
    throw error
  }
  if (response.status >= 400) throw failureForStatus(response.status)
  return { status: response.status, headers: response.headers, json: await readJson(response, signal) }
}

/** One timeout covers headers and body: a provider that stalls mid-body fails as "timeout". */
async function requestJson(fetchImpl: typeof fetch, url: string, init: JsonRequest): Promise<JsonResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.timeoutMs)
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(new ConnectorFailure("timeout")), { once: true })
  })
  aborted.catch(() => undefined)
  try {
    return await Promise.race([exchange(fetchImpl, url, init, controller.signal), aborted])
  } finally {
    clearTimeout(timer)
  }
}

export function postJson(fetchImpl: typeof fetch, url: string, init: PostInit): Promise<JsonResponse> {
  return requestJson(fetchImpl, url, { method: "POST", ...init })
}

export function getJson(fetchImpl: typeof fetch, url: string, init: { headers: Record<string, string>; timeoutMs: number }): Promise<JsonResponse> {
  return requestJson(fetchImpl, url, { method: "GET", ...init })
}
