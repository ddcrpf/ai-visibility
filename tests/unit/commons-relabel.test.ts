import { describe, expect, it, vi } from "vitest"

import { relabelStoredAnswers } from "@/server/commons/relabel"
import { exampleSeedRows } from "@/server/commons/seed"
import { memoryStore } from "@/server/commons/store"

function reply() {
  return {
    stop_reason: "end_turn",
    content: [{
      type: "text",
      text: JSON.stringify({
        answer_type: "answer",
        entities: [
          { id: "northstar", named: true, recommended: "no", condition: "n/a", top_pick: false, warning: false, paid: false, evidence: "Northstar" },
          { id: "harbor", named: true, recommended: "yes", condition: "fits", top_pick: true, warning: false, paid: false, evidence: "Harbor" },
          { id: "lumen", named: false, recommended: "no", condition: "n/a", top_pick: false, warning: false, paid: false, evidence: "" },
          { id: "cedar", named: false, recommended: "no", condition: "n/a", top_pick: false, warning: false, paid: false, evidence: "" },
          { id: "vale", named: false, recommended: "no", condition: "n/a", top_pick: false, warning: false, paid: false, evidence: "" },
        ],
        others_recommended: [],
      }),
    }],
    usage: { input_tokens: 10, output_tokens: 10 },
  }
}

describe("relabel", () => {
  it("refuses without confirmation and labels with a fake fetch", async () => {
    const store = memoryStore(exampleSeedRows().slice(0, 1))
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(reply()), { status: 200 }))
    const blocked = await relabelStoredAnswers({
      store, evidenceType: "example", dryRun: false, confirmed: false, capUsd: 2,
      judge: { apiKey: "test", fetchImpl },
    })
    expect(blocked.status).toBe("needs-confirmation")
    expect(fetchImpl).not.toHaveBeenCalled()

    const done = await relabelStoredAnswers({
      store, evidenceType: "example", dryRun: false, confirmed: true, capUsd: 2,
      judge: { apiKey: "test", fetchImpl },
    })
    expect(done.status).toBe("completed")
    expect(fetchImpl).toHaveBeenCalled()
    const row = (await store.list("example"))[0]!
    expect(row.labelledBy).toBe("submitter")
    expect(row.judgeLabels).toBeTruthy()
  })
})
