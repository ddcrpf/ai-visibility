import { notFound } from "next/navigation"

import { CommonsFrame } from "@/components/commons/commons-frame"
import { dictionaryText } from "@/server/commons/export"
import { commonsEnabled } from "@/server/commons/flag"

export default function DataPage() {
  if (!commonsEnabled()) notFound()
  return (
    <CommonsFrame>
      <p className="commons-kicker">Public dataset</p>
      <h1 className="commons-question">Downloads stay split by evidence type</h1>
      <p className="commons-lead">Volunteer, API and example rows are different kinds of evidence. They are never pooled. Only accepted rows are exported. Full answer text is left out. Terms for the dataset are not decided yet.</p>
      <div className="commons-list">
        <a href="/api/commons/export?evidence=example&format=jsonl">Example data JSONL</a>
        <a href="/api/commons/export?evidence=example&format=csv">Example data CSV</a>
        <a href="/api/commons/export?evidence=volunteer&format=jsonl">Volunteer JSONL</a>
        <a href="/api/commons/export?evidence=volunteer&format=csv">Volunteer CSV</a>
        <a href="/api/commons/export?evidence=api&format=jsonl">API JSONL</a>
        <a href="/api/commons/export?evidence=api&format=csv">API CSV</a>
        <a href="/api/commons/export?dictionary=1">Data dictionary</a>
      </div>
      <pre className="commons-lead" style={{ whiteSpace: "pre-wrap", marginTop: 24 }}>{dictionaryText()}</pre>
    </CommonsFrame>
  )
}
