"use client"

import { useEffect, useMemo, useState } from "react"

import {
  AGE_CONFIRMATION,
  CONSENT_CONFIRMATION,
  CONSENT_NOTICE,
  NOTICE_SHORT,
  NOTICE_VERSION,
} from "@/server/commons/notice"
import { assistantSplitLine } from "@/server/commons/compare"
import { HALF_HIGH, HALF_LOW } from "@/server/commons/thresholds"
import { findPersonalDetails } from "@/server/commons/privacy"
import { OTHER_NAMES } from "@/server/commons/types"

type Question = {
  id: string
  text: string
  kind: "same-wording" | "city-named"
  example: boolean
}

type CityHit = { id: string; label: string; name: string }
type Candidate = { name: string; known: boolean }
type TopPickCount = { name: string; count: number }
type Comparison = {
  sentence: string
  headline: string
  fallbackNote: string
  matchKind: string
  yourPublicPick: string | null
  sameTopPickCount: number
  group: {
    answerCount: number
    groupLabel: string
    band: string
    topPicks: TopPickCount[]
    assistantSplit: { assistant: "chatgpt" | "claude" | "gemini"; answerCount: number; band: "hidden" | "counts" | "percent"; leadingTopPick: string | null; topPicks: TopPickCount[] }[]
  }
}

const STEPS = ["Copy", "Paste", "Place", "Brands", "Review"] as const

export function ContributeFlow({ question, sampleAnswer, initialCity = null }: { question: Question; sampleAnswer: string | null; initialCity?: CityHit | null }) {
  const [step, setStep] = useState(0)
  const [answer, setAnswer] = useState("")
  const [assistant, setAssistant] = useState<"chatgpt" | "claude" | "gemini" | "">("")
  const [cityQuery, setCityQuery] = useState(initialCity?.label ?? "")
  const [hits, setHits] = useState<CityHit[]>([])
  const [city, setCity] = useState<CityHit | null>(initialCity)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [recommended, setRecommended] = useState<string[]>([])
  const [topPick, setTopPick] = useState<string | null>(null)
  const [noRecommendation, setNoRecommendation] = useState(false)
  const [noTopPick, setNoTopPick] = useState(false)
  const [added, setAdded] = useState("")
  const [signedIn, setSignedIn] = useState<"" | "yes" | "no" | "not_sure">("")
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [allowNumberLike, setAllowNumberLike] = useState(false)
  const [showFullNotice, setShowFullNotice] = useState(false)
  const [showAnswer, setShowAnswer] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [guess, setGuess] = useState<"few" | "half" | "most" | "skip" | null>(null)
  const [copied, setCopied] = useState(false)
  const [result, setResult] = useState<{
    id: string
    held: boolean
    holdMessage: string | null
    example: boolean
    deleteCode: string
    answeredOn: string
    comparison: Comparison | null
  } | null>(null)

  const questionText = useMemo(() => {
    if (question.kind !== "city-named") return question.text
    return question.text.replaceAll("{city}", city?.name ?? "your city")
  }, [question, city])

  const personal = findPersonalDetails(answer)
  const reduceMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

  useEffect(() => {
    if (cityQuery.trim().length < 2) return
    const handle = window.setTimeout(() => {
      void fetch(`/api/commons/cities?q=${encodeURIComponent(cityQuery)}`)
        .then((response) => response.json())
        .then((json: { cities?: CityHit[] }) => setHits(json.cities ?? []))
    }, 250)
    return () => window.clearTimeout(handle)
  }, [cityQuery])

  async function copyQuestion() {
    await navigator.clipboard.writeText(questionText)
  }

  async function loadCandidates() {
    if (personal.emails.length > 0 || (personal.phones.length > 0 && !allowNumberLike)) {
      setError("Remove the personal details shown below, then continue.")
      return
    }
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
    setCandidates(json.candidates ?? [])
    setRecommended([])
    setTopPick(null)
    setNoRecommendation(false)
    setNoTopPick(false)
    setStep(3)
  }

  function toggleBrand(name: string) {
    setNoRecommendation(false)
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
        recommended: noRecommendation ? [] : recommended,
        topPick: noTopPick || noRecommendation ? null : topPick,
        noRecommendation,
        noTopPick,
        signedIn: signedIn || null,
        consentAccepted,
        ageConfirmed,
        allowNumberLike,
        consentNoticeVersion: NOTICE_VERSION,
      }),
    })
    const json = await response.json() as typeof result & { error?: string }
    setBusy(false)
    if (!response.ok || !json) { setError(json?.error ?? "Could not submit."); return }
    setResult(json)
  }

  async function copyCode() {
    if (!result) return
    await navigator.clipboard.writeText(result.deleteCode)
    setCopied(true)
  }

  async function shareCard() {
    if (!result) return
    const response = await fetch(`/api/commons/answers/${result.id}/card?size=portrait`)
    const blob = await response.blob()
    const file = new File([blob], "answerledger-card.png", { type: "image/png" })
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: result.comparison?.headline ?? "Shared answer" })
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "answerledger-card.png"
    link.click()
    URL.revokeObjectURL(url)
  }

  async function copyImage() {
    if (!result) return
    const response = await fetch(`/api/commons/answers/${result.id}/card?size=landscape`)
    const blob = await response.blob()
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])
  }

  if (result) {
    const comparison = result.comparison
    const canGuess = Boolean(
      comparison
      && comparison.yourPublicPick
      && comparison.yourPublicPick !== OTHER_NAMES
      && comparison.group.band === "percent",
    )
    const showReveal = !canGuess || guess !== null
    return (
      <section className="commons-result" aria-live="polite">
        <h1 className="commons-question">{questionText}</h1>
        {result.held ? (
          <>
            <h2>Held for review</h2>
            <p className="commons-lead">{result.holdMessage}</p>
          </>
        ) : !showReveal ? (
          <div className="commons-card">
            <h2>How many other people got the same top pick?</h2>
            <p className="commons-muted">A guess stays on this page. It is not sent or saved. Few means under {Math.round(HALF_LOW * 100)}%. About half means {Math.round(HALF_LOW * 100)}% to {Math.round(HALF_HIGH * 100)}%. Most means over {Math.round(HALF_HIGH * 100)}%.</p>
            <div className="commons-choice">
              <button type="button" onClick={() => setGuess("few")}>Few</button>
              <button type="button" onClick={() => setGuess("half")}>About half</button>
              <button type="button" onClick={() => setGuess("most")}>Most</button>
            </div>
            <button className="commons-btn-secondary" type="button" style={{ marginTop: 12 }} onClick={() => setGuess("skip")}>Skip</button>
          </div>
        ) : (
          <div className={reduceMotion ? undefined : "commons-reveal"}>
            <p className="commons-kicker">The result</p>
            <h2 className="commons-question" style={{ fontSize: "clamp(32px, 6vw, 52px)" }}>{comparison?.headline}</h2>
            <p className="commons-lead">{comparison?.fallbackNote}</p>
            {comparison && comparison.group.band !== "hidden" ? (
              <div className="commons-bars" aria-label="Top picks among other answers">
                <p className="commons-kicker">Top picks among others</p>
                {comparison.group.topPicks.map((pick) => {
                  const share = comparison.group.answerCount ? pick.count / comparison.group.answerCount : 0
                  const value = comparison.group.band === "percent" ? `${Math.round(share * 100)}%` : String(pick.count)
                  return (
                    <div key={pick.name} className="commons-bar-row">
                      <span className="commons-bar-label">{pick.name}</span>
                      <span className="commons-bar-track">
                        <span className="commons-bar" style={{ width: `${share * 100}%` }} />
                      </span>
                      <span>{value}</span>
                    </div>
                  )
                })}
              </div>
            ) : null}
            <div className="commons-split">
              <p className="commons-kicker">Top picks by assistant</p>
              {comparison?.group.assistantSplit.map((item) => (
                <p key={item.assistant}>{assistantSplitLine(item)}</p>
              ))}
            </div>
            {/* The card is a generated PNG from our API, not a static asset. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="commons-card-image" src={`/api/commons/answers/${result.id}/card?size=portrait`} alt={comparison?.headline ?? "Share card for this answer"} />
            <div className="commons-row">
              <button className="commons-btn" type="button" onClick={() => void copyImage()}>Copy image</button>
              <button className="commons-btn-secondary" type="button" style={{ color: "var(--paper)", borderColor: "#5a4c3d" }} onClick={() => void shareCard()}>Share</button>
            </div>
            <p className="commons-download">
              <a href={`/api/commons/answers/${result.id}/card?size=portrait`}>Download portrait</a>
              {" · "}
              <a href={`/api/commons/answers/${result.id}/card?size=landscape`}>Download landscape</a>
              {" · "}
              <a href="/map">See the map</a>
            </p>
          </div>
        )}
        {result.held || showReveal ? (
          <div className="commons-delete-mini">
            <p>Delete code, shown only once</p>
            <p className="commons-code">{result.deleteCode}</p>
            <button className="commons-copy-code" type="button" onClick={() => void copyCode()}>{copied ? "Copied" : "Copy delete code"}</button>
          </div>
        ) : null}
      </section>
    )
  }

  return (
    <section className="commons-card">
      <div className="commons-steps" aria-hidden="true">
        {STEPS.map((label, index) => <span key={label} data-on={index <= step} />)}
      </div>
      {step < 5 ? <h1 className="commons-question" style={{ fontSize: 32, color: "inherit" }}>{questionText}</h1> : null}
      {step === 0 ? (
        <>
          <h2>Ask it in a fresh chat</h2>
          <p className="commons-muted">Copy the question, open ChatGPT, Claude or Gemini, start a new chat, and paste it.</p>
          <button className="commons-btn" type="button" onClick={copyQuestion}>Copy the question</button>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(1)}>I have the answer</button>
          </div>
        </>
      ) : null}
      {step === 1 ? (
        <>
          <h2>Paste the answer</h2>
          <p className="commons-warn">Remove your name, email, phone number, and anything else personal before you paste. Links in the answer stay private.</p>
          <label className="commons-muted" htmlFor="answer">Assistant answer</label>
          <textarea id="answer" value={answer} onChange={(event) => { setAnswer(event.target.value); setAllowNumberLike(false) }} />
          {personal.emails.length > 0 ? <p className="commons-warn">This looks like an email address: {personal.emails.join(", ")}</p> : null}
          {personal.phones.length > 0 ? (
            <p className="commons-warn">
              This looks like a phone number: {personal.phones.join(", ")}. Remove it, or confirm it is not a phone number.
              <button className="commons-btn-secondary" type="button" onClick={() => setAllowNumberLike(true)}>This is not a phone number</button>
            </p>
          ) : null}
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
          <input type="search" value={cityQuery} onChange={(event) => setCityQuery(event.target.value)} placeholder="Search a city" aria-label="Search a city" />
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
          <p className="commons-muted">Were you signed in? Optional.</p>
          <div className="commons-choice">
            {([["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]] as const).map(([value, label]) => (
              <button key={value} type="button" data-on={signedIn === value} onClick={() => setSignedIn(signedIn === value ? "" : value)}>{label}</button>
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
          <p className="commons-muted">Tick the names the answer recommended, then mark the top pick. Nothing is ticked for you.</p>
          <div className="commons-hits">
            {candidates.map((item) => (
              <div key={item.name} className="commons-brand" data-on={recommended.includes(item.name)}>
                <label>
                  <input type="checkbox" checked={recommended.includes(item.name)} onChange={() => toggleBrand(item.name)} /> {item.name}
                  {item.known ? "" : " · not yet reviewed"}
                </label>
                <label>
                  <input type="radio" name="top" aria-label={`Top pick: ${item.name}`} checked={topPick === item.name} onChange={() => { setNoTopPick(false); setTopPick(item.name); if (!recommended.includes(item.name)) toggleBrand(item.name) }} /> Top pick
                </label>
              </div>
            ))}
          </div>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => { setNoRecommendation(true); setRecommended([]); setTopPick(null); setNoTopPick(true) }}>{"It didn't recommend any"}</button>
            <button className="commons-btn-secondary" type="button" onClick={() => { setNoTopPick(true); setTopPick(null) }}>No clear top pick</button>
          </div>
          <div className="commons-row">
            <input type="text" value={added} onChange={(event) => setAdded(event.target.value)} placeholder="Add a name" aria-label="Add a name" />
            <button className="commons-btn-secondary" type="button" onClick={addBrand}>Add</button>
          </div>
          <div className="commons-row">
            <button className="commons-btn-secondary" type="button" onClick={() => setStep(2)}>Back</button>
            <button className="commons-btn" type="button" disabled={!noRecommendation && (recommended.length === 0 || (!noTopPick && !topPick))} onClick={() => setStep(4)}>Review what will be shared</button>
          </div>
        </>
      ) : null}
      {step === 4 ? (
        <>
          <h2>Review before sharing</h2>
          <p><strong>Question:</strong> {questionText}</p>
          <p><strong>Assistant:</strong> {assistant === "chatgpt" ? "ChatGPT" : assistant === "claude" ? "Claude" : "Gemini"}</p>
          <p><strong>City:</strong> {city?.label}</p>
          <p><strong>Date:</strong> {new Date().toISOString().slice(0, 10)}</p>
          <p><strong>Signed in:</strong> {signedIn === "yes" ? "Yes" : signedIn === "no" ? "No" : signedIn === "not_sure" ? "Not sure" : "Not answered"}</p>
          <p><strong>Recommended:</strong> {noRecommendation ? "It didn't recommend any" : recommended.join(", ")}</p>
          <p><strong>Top pick:</strong> {noTopPick || noRecommendation ? "No clear top pick" : topPick}</p>
          <button className="commons-btn-secondary" type="button" onClick={() => setShowAnswer((value) => !value)}>{showAnswer ? "Hide the pasted answer" : "Show the pasted answer"}</button>
          {showAnswer ? <pre className="commons-muted" style={{ whiteSpace: "pre-wrap" }}>{answer}</pre> : <p className="commons-muted">{answer.slice(0, 140)}{answer.length > 140 ? "…" : ""}</p>}
          <ul className="commons-muted">
            {NOTICE_SHORT.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <button className="commons-btn-secondary" type="button" onClick={() => setShowFullNotice((value) => !value)}>Full details</button>
          {showFullNotice ? <div className="commons-muted" style={{ whiteSpace: "pre-wrap" }}>{CONSENT_NOTICE}</div> : null}
          <label className="commons-check">
            <input type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} /> {CONSENT_CONFIRMATION}
          </label>
          <label className="commons-check">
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
