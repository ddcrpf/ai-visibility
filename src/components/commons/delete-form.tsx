"use client"

import { useState } from "react"

export function DeleteForm() {
  const [code, setCode] = useState("")
  const [message, setMessage] = useState<string | null>(null)

  async function submit() {
    const response = await fetch("/api/commons/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    })
    const json = await response.json() as { error?: string; note?: string }
    setMessage(json.note ?? json.error ?? "That code did not remove an answer.")
  }

  return (
    <section className="commons-card">
      <h2>Enter the delete code</h2>
      <p className="commons-muted">The code was shown once after you shared. Copies already downloaded cannot be recalled.</p>
      <input type="text" value={code} onChange={(event) => setCode(event.target.value)} aria-label="Delete code" />
      <div className="commons-row">
        <button className="commons-btn" type="button" onClick={() => void submit()}>Remove the answer</button>
      </div>
      {message ? <p className="commons-warn">{message}</p> : null}
    </section>
  )
}
