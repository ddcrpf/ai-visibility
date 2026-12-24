import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { getStore } from "@/server/commons/store"
import { commonsEnabled } from "@/server/commons/flag"

export const dynamic = "force-dynamic"

export default async function ReviewPage() {
  if (!commonsEnabled() || process.env.APP_COMMONS_REVIEW !== "true") notFound()
  const store = await getStore()
  const held = [
    ...(await store.list("example")),
    ...(await store.list("volunteer")),
    ...(await store.list("api")),
  ].filter((row) => row.moderationStatus === "held")
  return (
    <CommonsFrame>
      <p className="commons-kicker">Local review</p>
      <h1 className="commons-question">Held answers</h1>
      <p className="commons-lead">This page is available only when APP_COMMONS_REVIEW=true. Held answers are not counted or exported.</p>
      <div className="commons-list">
        {held.length === 0 ? <p>No held answers.</p> : held.map((row) => (
          <article key={row.id}>
            <p className="commons-banner">{row.evidenceType}</p>
            <p>{row.questionText}</p>
            <p>{row.cityName}, {row.countryName} · {row.assistant} · {row.moderationReason}</p>
            <pre style={{ whiteSpace: "pre-wrap" }}>{row.answerText}</pre>
          </article>
        ))}
      </div>
    </CommonsFrame>
  )
}
