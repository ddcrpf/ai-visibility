import { describe, expect, it, vi } from "vitest"
import { createBrightDataGoogleConnector, productCards, searchUrl } from "@/server/measurement/connectors/brightdata-google"
import { NO_ANSWER_SHOWN, type FrozenTarget, type MeasurementPlan, type MeasurementTask } from "@/server/measurement/contracts"
import { TARGET_REGISTRY, connectorFor } from "@/server/measurement/targets"
import { dispatchMeasurementTask } from "@/server/measurement/worker/connector-dispatch"
import type { LeasedMeasurementTask } from "@/server/measurement/worker/adapter"

const target: FrozenTarget = { key: "google-ai-overview", connectorId: "brightdata-google-aio", connectorVersion: "brightdata-serp-v1", sourceClass: "licensed-feed", model: null, enabled: true, markets: ["IN"], languages: ["en"], supportsCitations: true }
const task: MeasurementTask = { key: "k", targetKey: target.key, questionId: "q", questionText: "best vitamin c serum for oily skin", repetition: 1, city: "chennai" }
const plan: MeasurementPlan = { runId: "r", organizationId: "o", studyVersionId: "s", market: "IN", language: "en", targets: [target], unavailable: [], tasks: [task], cities: ["chennai"] }
const leased: LeasedMeasurementTask = { taskId: "id", organizationId: "o", runId: "r", targetKey: target.key, questionId: "q", input: { city: "chennai" }, providerKey: target.key, leaseToken: "fence", attempts: 1, createdAt: "2026-11-15" }

const general = { location: "Chennai, Tamil Nadu" }
// The shape Bright Data returned on 2026-11-15: source names trail the sentences, and the product cards are only in the page.
const overview = {
  texts: [
    { type: "paragraph", snippet: "Oily skin needs lightweight formulas that do not clog pores. Acme Glow +2", links: [{ link: "https://acmeglow.example/x" }] },
    { type: "paragraph", snippet: "Top options include:" },
    { type: "list", title: "Quick tips", list: [{ type: "paragraph", snippet: "Start with a 10% concentration if you are a beginner." }] },
  ],
  references: [{ href: "https://acmeglow.example/x?utm_source=google", title: "Vitamin C | Acme Glow", index: 0 }],
}
const html = `<div>Oily skin needs <b>lightweight</b> formulas that do not clog pores.</div><span>Acme Glow</span><span>+2</span>
  <div>Top options include:</div>
  <div>Minimalist Vitamin C 10% Face Serum</div><span aria-label="₹285.00.">₹285.00</span><span>Minimalist</span><span>&amp; more</span><span>4.1</span><span>(3.5K)</span><span>Go to product viewer dialog for this item.</span>
  <div>Quick tips</div><li>Start with a 10% concentration if you are a beginner.</li>
  <div>Dot &amp; Key Serum</div><span>₹499.00</span><span>Nykaa</span><span>4.4</span><span>(2K)</span><span>Go to product viewer dialog for this item.</span>`

function dispatch(body: unknown) {
  const fetchImpl = vi.fn<typeof fetch>(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 }))
  const connector = createBrightDataGoogleConnector({ apiToken: "test-token-not-real", zone: "serp_zone", fetchImpl })
  return { fetchImpl, outcome: dispatchMeasurementTask(leased, { target, plan, task, connector, enabled: true }) }
}

describe("Bright Data Google AI Overview connector", () => {
  it("searches from the task's city and asks for the AI Overview with the page", async () => {
    const { fetchImpl, outcome } = dispatch({ general, ai_overview: overview, html })
    await outcome
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe("https://api.brightdata.com/request")
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer test-token-not-real")
    const sent = new URL(JSON.parse(init?.body as string).url)
    expect(Object.fromEntries(sent.searchParams)).toEqual({
      q: task.questionText, gl: "in", hl: "en", brd_json: "html", brd_ai_overview: "2", uule: "Chennai,Tamil Nadu,India",
    })
    expect(new URL(searchUrl({ ...task, city: "delhi" }, "IN", "en")).searchParams.get("uule")).toBe("Delhi,India")
    expect(new URL(searchUrl({ ...task, city: undefined }, "IN", "en")).searchParams.has("uule")).toBe(false)
  })

  it("drops trailing source names and adds the product cards shown inside the Overview", async () => {
    const outcome = await dispatch({ general, ai_overview: overview, html }).outcome
    expect(outcome).toMatchObject({ ok: true, usage: { requests: 1, searchCalls: 1 } })
    if (!outcome.ok) throw new Error("expected an observation")
    expect(outcome.observation.answerText).toBe([
      "Oily skin needs lightweight formulas that do not clog pores.",
      "Top options include:",
      "## Quick tips",
      "- Start with a 10% concentration if you are a beginner.",
      "## Products shown in the answer",
      "- Minimalist Vitamin C 10% Face Serum",
    ].join("\n"))
    expect(outcome.observation.citations).toEqual([{ url: "https://acmeglow.example/x", title: "Vitamin C | Acme Glow", kind: "search" }])
    expect(outcome.observation).toMatchObject({ returnedModel: null, vendorCache: null })
  })

  it("never credits a product card outside the Overview's text to the Overview", () => {
    expect(productCards(html, ["Oily skin needs lightweight formulas", "Start with a 10% concentration"])).toEqual(["Minimalist Vitamin C 10% Face Serum"])
    expect(productCards(html, ["Text that is not on the page at all", "Start with a 10% concentration"])).toEqual([])
  })

  it("records a search with no AI Overview as collected, with the no-answer marker", async () => {
    const outcome = await dispatch({ general, organic: [] }).outcome
    expect(outcome).toMatchObject({ ok: true, observation: { answerText: NO_ANSWER_SHOWN, citations: [] } })
  })

  it("fails, and can be retried, when the search ran from another place or the body is empty", async () => {
    expect(await dispatch({ general: { location: "Unknown" }, ai_overview: overview }).outcome).toMatchObject({ ok: false, errorCode: "provider-error" })
    expect(await dispatch("").outcome).toMatchObject({ ok: false, errorCode: "provider-error" })
  })

  it("is offered only when its switch, token and zone are all set", () => {
    const env = { APP_ENABLE_PROVIDER_CONNECTORS: "true", BRIGHTDATA_API_TOKEN: "t", BRIGHTDATA_SERP_ZONE: "z" }
    const enabled = (extra: object) => TARGET_REGISTRY({ ...env, ...extra }).find((entry) => entry.key === "google-ai-overview")?.enabled
    expect(enabled({})).toBeUndefined()
    expect(enabled({ APP_ENABLE_GOOGLE_AIO: "true" })).toBe(true)
    expect(connectorFor("google-ai-overview", env)).toBeNull()
    expect(connectorFor("google-ai-overview", { ...env, APP_ENABLE_GOOGLE_AIO: "true" })?.id).toBe("brightdata-google-aio")
  })
})
