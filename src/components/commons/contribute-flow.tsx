"use client"

import { useMemo, useState } from "react"

import { AGE_CONFIRMATION, CONSENT_CONFIRMATION, CONSENT_NOTICE, NOTICE_VERSION } from "@/server/commons/notice"

type Question = {
  id: string
  text: string
  kind: "same-wording" | "city-named"
  example: boolean
}

type CityHit = { id: string; label: string; name: string }
type Candidate = { name: string; known: boolean }
type Comparison = {
  sentence: string
  fallbackNote: string
  group: { answerCount: number; groupLabel: string; band: string }
}

const STEPS = ["Copy", "Paste", "Place", "Brands", "Review"] as const

export function ContributeFlow({ question, sampleAnswer }: { question: Question; sampleAnswer: string | null }) {
  const [step, setStep] = useState(0)
  const [answer, setAnswer] = useState("")
  const [assistant, setAssistant] = useState<"chatgpt" | "claude" | "gemini" | "">("")
  const [cityQuery, setCityQuery] = useState("")
  const [hits, setHits] = useState<CityHit[]>([])
  const [city, setCity] = useState<CityHit | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [recommended, setRecommended] = useState<string[]>([])
  const [topPick, setTopPick] = useState<string | null>(null)
  const [added, setAdded] = useState("")
  const [signedIn, setSignedIn] = useState<"" | "yes" | "no" | "not_sure">("")
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{
    id: string
    held: boolean
    holdMessage: string | null
    example: boolean
    deleteCode: string
    comparison: Comparison | null
  } | null>(null)

  const questionText = useMemo(() => {
    if (question.kind !== "city-named") return question.text
    return question.text.replaceAll("{city}", city?.name ?? "your city")
  }, [question, city])

  async function copyQuestion() {
    await navigator.clipboard.writeText(questionText)
  }

  async function search(next: string) {
    setCityQuery(next)
    if (next.trim().length < 2) { setHits([]); return }
    const response = await fetch(`/api/commons/cities?q=${encodeURIComponent(next)}`)
    const json = await response.json() as { cities?: CityHit[] }
    setHits(json.cities ?? [])
  }

  async function loadCandidates() {
    setBusy(true)
    setError(null)
    const response = await fetch("/api/commons/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: question.id, answerText: answer }),
    })
    const json = await response.json() as { candidates?: Candidate[]; error?: string }
    setBusy(false)
    if (!response.ok) { setError(json.error ?? "Could not read brands."); return }
    const next = json.candidates ?? []
    setCandidates(next)
    setRecommended([])
    setTopPick(null)
    setStep(3)
  }

  function toggleBrand(name: string) {
    setRecommended((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name])
    if (topPick === name) setTopPick(null)
  }

  function addBrand() {
    const name = added.trim()
    if (!name) return
    if (!candidates.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setCandidates((current) => [...current, { name, known: false }])
    }
    setRecommended((current) => current.includes(name) ? current : [...current, name])
    setAdded("")
  }

  async function submit() {
    if (!assistant || !city) return
    setBusy(true)
    setError(null)
    const response = await fetch("/api/commons/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        questionId: question.id,
        answerText: answer,
        assistant,
        cityId: city.id,
        recommended,
        topPick,
        signedIn: signedIn || null,
        consentAccepted,
        ageConfirmed,
        consentNoticeVersion: NOTICE_VERSION,
      }),
    })
    const json = await response.json() as typeof result & { error?: string }
    setBusy(false)
    if (!response.ok || !json) { setError(json?.error ?? "Could not submit."); return }
    setResult(json)
  }

  if (result) {
    return (
      <section className="commons-result" aria-live="polite">
        {result.example ? <p className="commons-banner">Example data</p> : null}
        <h2>{result.held ? "Held for review" : "How this answer compares"}</h2>
        {result.held ? <p className="commons-lead">{result.holdMessage}</p> : (
          <>
            <p className="commons-question" style={{ fontSize: "clamp(28px, 5vw, 44px)" }}>{result.comparison?.sentence}</p>
            <p className="commons-lead">{result.comparison?.fallbackNote}</p>
            <p className="commons-lead">These are AI-generated answers shared by volunteers. They are unverified. AnswerLedger is not affiliated with OpenAI, Anthropic or Google.</p>
            <div className="commons-row">
              <a className="commons-btn" href={`/api/commons/answers/${result.id}/card?size=landscape`}>Download landscape card</a>
              <a className="commons-btn-secondary" href={`/api/commons/answers/${result.id}/card?size=portrait`} style={{ color: "var(--paper)", borderColor: "#5a4c3d" }}>Download portrait card</a>
            </div>
          </>
        )}
        <div className="commons-card" style={{ marginTop: 20 }}>
          <h2>Delete code</h2>
          <p className="commons-muted">This code is shown once. Keep it if you may want to delete the answer. Entering it removes the stored answer text and its labels from the database, the totals and future downloads. Copies already downloaded cannot be recalled.</p>
          <p className="commons-code">{result.deleteCode}</p>
        </div>
      </section>
    )
  }

  return (
    <section className="commons-card">
      <div className="commons-steps" aria-hidden="true">
        {STEPS.map((label, index) => <span key={label} data-on={index <= step} />)}
      </div>
      {question.example ? <p className="commons-banner">Example data</p> : null}
      {step === 0 ? (
        <>
          <h2>Ask it in a fresh chat</h2>
          <p className="commons-muted">Copy the question, open ChatGPT, Claude or Gemini, start a new chat, and paste it. Do not paste a chat that already has personal details.</p>
          <p className="commons-question" style={{ fontSize: 28, color: "inherit" }}>{questionText}</p>
          <button className="commons-btn" type="button" onClick={copyQuestion}>Copy the question</button>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(1)}>I have the answer</button>
          </div>
        </>
      ) : null}
      {step === 1 ? (
        <>
          <h2>Paste the answer</h2>
          <p className="commons-warn">Remove your name, email, phone number, location finer than the city, and anything else personal before you paste.</p>
          <label className="commons-muted" htmlFor="answer">Assistant answer</label>
          <textarea id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} />
          {sampleAnswer ? (
            <button className="commons-btn-secondary" type="button" style={{ marginTop: 10 }} onClick={() => setAnswer(sampleAnswer)}>Use the sample answer</button>
          ) : null}
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(0)}>Back</button>
            <button className="commons-btn" type="button" disabled={answer.trim().length < 40} onClick={() => setStep(2)}>Continue</button>
          </div>
        </>
      ) : null}
      {step === 2 ? (
        <>
          <h2>City and assistant</h2>
          <p className="commons-muted">Search any city. Names that exist in more than one place show the region and country.</p>
          <input type="search" value={cityQuery} onChange={(event) => void search(event.target.value)} placeholder="Search a city" aria-label="Search a city" />
          <div className="commons-hits">
            {hits.map((hit) => (
              <button key={hit.id} className="commons-hit" type="button" onClick={() => { setCity(hit); setCityQuery(hit.label) }}>{hit.label}</button>
            ))}
          </div>
          {city ? <p className="commons-muted">Selected: {city.label}</p> : null}
          <div className="commons-choice" style={{ marginTop: 12 }}>
            {(["chatgpt", "claude", "gemini"] as const).map((item) => (
              <button key={item} type="button" data-on={assistant === item} onClick={() => setAssistant(item)}>
                {item === "chatgpt" ? "ChatGPT" : item === "claude" ? "Claude" : "Gemini"}
              </button>
            ))}
          </div>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(1)}>Back</button>
            <button className="commons-btn" type="button" disabled={!city || !assistant || busy} onClick={() => void loadCandidates()}>Continue</button>
          </div>
        </>
      ) : null}
      {step === 3 ? (
        <>
          <h2>Which names did it recommend?</h2>
          <p className="commons-muted">Tick the names the answer recommended, then mark the top pick. You can fix a name or add one.</p>
          <div className="commons-hits">
            {candidates.map((item) => (
              <div key={item.name} className="commons-brand" data-on={recommended.includes(item.name)}>
                <label>
                  <input type="checkbox" checked={recommended.includes(item.name)} onChange={() => toggleBrand(item.name)} /> {item.name}
                  {item.known ? "" : " · not on the known list"}
                </label>
                <label>
                  <input type="radio" name="top" aria-label={`Top pick: ${item.name}`} checked={topPick === item.name} onChange={() => { setTopPick(item.name); if (!recommended.includes(item.name)) toggleBrand(item.name) }} /> Top pick
                </label>
              </div>
            ))}
          </div>
          <div className="commons-row">
            <input type="text" value={added} onChange={(event) => setAdded(event.target.value)} placeholder="Add a name" aria-label="Add a name" />
            <button className="commons-btn-secondary" type="button" onClick={addBrand}>Add</button>
          </div>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(2)}>Back</button>
            <button className="commons-btn" type="button" disabled={!topPick} onClick={() => setStep(4)}>Review what will be shared</button>
          </div>
        </>
      ) : null}
      {step === 4 ? (
        <>
          <h2>Review before sharing</h2>
          <p className="commons-muted">This is exactly what will be stored and what will be public.</p>
          <p><strong>Question:</strong> {questionText}</p>
          <p><strong>Assistant:</strong> {assistant === "chatgpt" ? "ChatGPT" : assistant === "claude" ? "Claude" : "Gemini"}</p>
          <p><strong>City:</strong> {city?.label}</p>
          <p><strong>Recommended:</strong> {recommended.join(", ") || "none"}</p>
          <p><strong>Top pick:</strong> {topPick}</p>
          <p className="commons-muted">Were you signed in? Optional.</p>
          <div className="commons-choice">
            {([["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]] as const).map(([value, label]) => (
              <button key={value} type="button" data-on={signedIn === value} onClick={() => setSignedIn(signedIn === value ? "" : value)}>{label}</button>
            ))}
          </div>
          <p className="commons-warn">Remove personal details from the pasted answer. The full answer stays private.</p>
          <div className="commons-muted" style={{ whiteSpace: "pre-wrap", fontSize: 16, color: "#3f3428" }}>{CONSENT_NOTICE}</div>
          <label className="commons-muted" style={{ display: "block", marginTop: 12 }}>
            <input type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} /> {CONSENT_CONFIRMATION}
          </label>
          <label className="commons-muted" style={{ display: "block", marginTop: 8 }}>
            <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} /> {AGE_CONFIRMATION}
          </label>
          {error ? <p className="commons-warn">{error}</p> : null}
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(3)}>Back</button>
            <button className="commons-btn" type="button" disabled={busy || !consentAccepted || !ageConfirmed} onClick={() => void submit()}>Share this answer</button>
          </div>
        </>
      ) : null}
      {error && step !== 4 ? <p className="commons-warn">{error}</p> : null}
    </section>
  )
}
