import { afterEach, describe, expect, it, vi } from "vitest"

import { ConnectorFailure } from "@/server/measurement/connector-error"
import { postJson } from "@/server/measurement/connectors/http"

const init = { headers: {}, body: {}, timeoutMs: 50 }

function stalledBodyFetch(): typeof fetch {
  return (async () => ({
    status: 200,
    headers: new Headers(),
    json: () => new Promise(() => undefined),
  })) as unknown as typeof fetch
}

describe("postJson", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("fails with timeout when the body stalls after the headers arrive", async () => {
    vi.useFakeTimers()
    const pending = postJson(stalledBodyFetch(), "https://provider.test", init).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(60)

    const error = await pending
    expect(error).toBeInstanceOf(ConnectorFailure)
    expect((error as ConnectorFailure).code).toBe("timeout")
  })

  it("keeps the abort signal armed until the body has been read", async () => {
    let signal: AbortSignal | undefined
    const fetchImpl = (async (_url: string, request: RequestInit) => {
      signal = request.signal ?? undefined
      return { status: 200, headers: new Headers(), json: async () => ({ ok: signal?.aborted === false }) }
    }) as unknown as typeof fetch

    await expect(postJson(fetchImpl, "https://provider.test", init)).resolves.toMatchObject({ status: 200, json: { ok: true } })
  })

  it("reports a non-JSON body as a provider error, not a timeout", async () => {
    const fetchImpl = (async () => ({ status: 200, headers: new Headers(), json: async () => { throw new SyntaxError("bad") } })) as unknown as typeof fetch

    await expect(postJson(fetchImpl, "https://provider.test", init)).rejects.toThrow("provider returned a non-JSON body")
  })
})
