import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import readline from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"

import { PROJECT_BIN, PROJECT_NAME, PROJECT_POSITIONING, PROJECT_TAGLINE } from "../src/project"
import { estimateStudy, executeStudy, formatEstimate, type StudyConfig } from "../src/server/measurement/quickstart/run"
import { memoryStore, postgresStore } from "../src/server/measurement/quickstart/store"

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  if (index < 0) return undefined
  return argv[index + 1]
}

function has(argv: string[], name: string): boolean {
  return argv.includes(name)
}

async function confirm(estimate: string): Promise<boolean> {
  output.write(`${estimate}\n`)
  if (!input.isTTY) {
    output.write("No confirmation and no terminal. Re-run with --yes after reading the estimate. Nothing was called.\n")
    return false
  }
  const rl = readline.createInterface({ input, output })
  const answer = (await rl.question("Run these paid calls? [y/N] ")).trim().toLowerCase()
  rl.close()
  return answer === "y" || answer === "yes"
}

function printHelp(): void {
  output.write(`${PROJECT_NAME} — ${PROJECT_TAGLINE}\n${PROJECT_POSITIONING}\n\n`)
  output.write(`Usage: ${PROJECT_BIN} [options]\n`)
  output.write(`       npm run quickstart -- [options]\n\n`)
  output.write(`  --dry-run           Plan and label locally. No provider calls.\n`)
  output.write(`  --yes               Confirm a paid run after the estimate is printed.\n`)
  output.write(`  --spend-cap USD     Spend cap. A call starts only if spend so far plus that call's reserve fits. Also SPEND_CAP_USD. Required for a paid run.\n`)
  output.write(`  --config PATH       Study JSON. Default examples/sunscreens-india.json.\n`)
  output.write(`  --collector ID      One collector instead of the study list.\n`)
  output.write(`  --no-judge          Skip labelling.\n`)
  output.write(`  --resume ID         Continue a paid run that stopped, skipping tasks already stored.\n`)
  output.write(`  --new-run           Start a new paid run even if an unfinished run is stored.\n`)
  output.write(`  --help              Show this help.\n`)
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  if (has(argv, "--help") || has(argv, "-h")) {
    printHelp()
    return 0
  }
  const dryRun = has(argv, "--dry-run") || process.env.QUICKSTART_DRY_RUN === "true"
  const yes = has(argv, "--yes") || process.env.QUICKSTART_CONFIRM === "yes"
  const configPath = flag(argv, "--config") || process.env.QUICKSTART_CONFIG || "examples/sunscreens-india.json"
  const capRaw = flag(argv, "--spend-cap") || process.env.SPEND_CAP_USD
  const capUsd = capRaw === undefined || capRaw === "" ? null : Number(capRaw)
  if (capUsd !== null && (!Number.isFinite(capUsd) || capUsd <= 0)) throw new Error("--spend-cap must be a finite number of USD greater than 0")
  const config = JSON.parse(readFileSync(configPath, "utf8")) as StudyConfig
  if (has(argv, "--no-judge")) config.judge = false
  const collector = flag(argv, "--collector")
  if (collector) config.collectors = [collector]

  output.write(`${PROJECT_NAME} — ${PROJECT_TAGLINE}\nStudy: ${config.name}\n`)
  const estimate = formatEstimate(estimateStudy(config, process.env, capUsd), dryRun)
  let confirmed = dryRun || yes
  if (!dryRun && !yes) confirmed = await confirm(estimate)
  else output.write(`${estimate}\n`)
  if (!dryRun && !confirmed) return 2

  const store = process.env.DATABASE_URL ? await postgresStore(process.env.DATABASE_URL) : memoryStore()
  const resumeId = flag(argv, "--resume")
  let report
  try {
    if (!dryRun && "runningRunId" in store) {
      const running = resumeId ?? await store.runningRunId?.() ?? null
      if (running && !resumeId && !has(argv, "--new-run")) {
        throw new Error(`Run ${running} stopped before it finished. Re-run with --resume ${running}, or --new-run to start over.`)
      }
    }
    const prior = resumeId && store.loadRun ? await store.loadRun(resumeId) : null
    const runId = resumeId ?? randomUUID()
    if (!dryRun) {
      await store.save({
        runId, name: config.name, status: "running", dryRun, estimate: estimateStudy(config, process.env, capUsd),
        spentUsd: prior?.spentUsd ?? 0, spendCapUsd: capUsd, results: prior?.results ?? [],
        brandId: config.brand.id, brandName: config.brand.name,
      })
    }
    report = await executeStudy(config, {
      env: process.env, dryRun, confirmed: dryRun || confirmed, capUsd, runId,
      skipTaskKeys: prior ? new Set(prior.results.map((row) => row.taskKey).filter(Boolean)) : undefined,
      priorResults: prior?.results, priorSpentUsd: prior?.spentUsd,
      onProgress: dryRun ? undefined : async (progress) => { await store.save({ ...progress, status: "running" }) },
    })
    await store.save(report)
  } finally {
    await store.close()
  }
  if (!process.env.DATABASE_URL) output.write("No DATABASE_URL: results were not stored.\n")
  else output.write("Open the local results page: http://127.0.0.1:3000/quickstart\n")
  output.write(`Status: ${report.status}. Spent $${report.spentUsd.toFixed(4)}. ${report.results.length} result(s).\n`)
  for (const row of report.results) {
    const labels = row.labels?.entities.map((entity) => `${entity.id}:${entity.recommended}/${entity.condition ?? "n/a"}`).join(" ") ?? row.error ?? ""
    output.write(`  ${row.collectorId} ${row.city ?? row.locationSupport} r${row.repetition} — ${labels}\n`)
  }
  return report.status === "completed" ? 0 : 1
}

main().then((code) => process.exit(code)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`${message}\n`)
  process.exit(1)
})
