import Link from "next/link"
import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { CommonsMap } from "@/components/commons/commons-map"
import { mapQuestion } from "@/server/commons/catalog"
import { commonsEnabled } from "@/server/commons/flag"
import { landPaths, loadMapPayload } from "@/server/commons/map"
import { getStore } from "@/server/commons/store"

export const dynamic = "force-dynamic"

export default async function MapPage({ searchParams }: { searchParams: Promise<{ question?: string }> }) {
  if (!commonsEnabled()) notFound()
  const { question: questionId } = await searchParams
  const question = mapQuestion(questionId)
  const payload = await loadMapPayload(await getStore(), question)
  return (
    <CommonsFrame wide>
      <p className="commons-kicker">Today’s question</p>
      {payload.example ? <p className="commons-banner">Example data</p> : null}
      <h1 className="commons-question">{payload.questionText}</h1>
      <p className="commons-lead">{payload.totalAnswers} answers shared.</p>
      <p className="commons-map-add">
        <Link className="commons-btn" href="/today">Add your own</Link>
      </p>
      <CommonsMap payload={payload} worldLand={landPaths("world")} regionLand={landPaths("region")} indiaLand={landPaths("india")} />
      <p className="commons-muted" style={{ marginTop: 16 }}>Land outline: Natural Earth 1:110m Land, public domain.</p>
    </CommonsFrame>
  )
}
