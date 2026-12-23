import { readFileSync, writeFileSync } from "node:fs"

import { agreementByLabel, exportForLabelling, mergeJudgeSidecar, readLabelledSheet, toJudgeSidecar, toLabellingCsv, toLabellingJsonl, type LabelledAnswer } from "../src/server/measurement/analysis/judge-agreement"

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index < 0 ? undefined : argv[index + 1]
}

function loadRows(path: string): LabelledAnswer[] {
  const text = readFileSync(path, "utf8")
  if (path.endsWith(".csv")) return readLabelledSheet(text)
  return text.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line) as LabelledAnswer)
}

const argv = process.argv.slice(2)
const source = flag(argv, "--from")
if (!source) {
  process.stderr.write("Usage: npm run agree -- --from answers.jsonl --limit 20 --out labels.csv\n       npm run agree -- --from labelled.csv\n")
  process.exit(1)
}
const limit = Number(flag(argv, "--limit") ?? "20")
const rows = loadRows(source)
const out = flag(argv, "--out")
if (out) {
  const exported = exportForLabelling(rows, limit)
  writeFileSync(out, out.endsWith(".jsonl") ? toLabellingJsonl(exported) : toLabellingCsv(exported))
  if (!out.endsWith(".jsonl")) writeFileSync(`${out}.judge.csv`, toJudgeSidecar(exported))
  process.stdout.write(`Wrote ${exported.length} row(s) to ${out}. Judge labels are in ${out}.judge.csv, not on the human sheet.\n`)
}
const judgePath = flag(argv, "--judge")
const merged = judgePath ? mergeJudgeSidecar(rows, readFileSync(judgePath, "utf8")) : rows
const scored = merged.filter((row) => row.human && Object.keys(row.human).length > 0)
if (scored.length === 0) {
  process.stdout.write("No human labels yet. Fill the human_* columns and run this again.\n")
  process.exit(0)
}
for (const item of agreementByLabel(scored)) {
  const kappa = item.kappa === null ? "n/a" : item.kappa.toFixed(3)
  process.stdout.write(`${item.label}: kappa ${kappa} (${item.agreed}/${item.n} agreed)\n`)
}
