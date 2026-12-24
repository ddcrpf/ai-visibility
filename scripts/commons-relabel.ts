import readline from "node:readline/promises"
import { stdin as input, stdout as output } from "node:process"

import { planRelabel, relabelStoredAnswers } from "../src/server/commons/relabel"
import { postgresStore } from "../src/server/commons/store"
import { assertLocalDatabaseUrl } from "../src/server/commons/local-db"
import type { EvidenceType } from "../src/server/commons/types"

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index < 0 ? undefined : argv[index + 1]
}

async function confirm(text: string): Promise<boolean> {
  output.write(`${text}\n`)
  if (!input.isTTY) {
    output.write("No confirmation and no terminal. Re-run with --yes after reading the estimate. Nothing was called.\n")
    return false
  }
  const rl = readline.createInterface({ input, output })
  const answer = (await rl.question("Run these paid judge calls? [y/N] ")).trim().toLowerCase()
  rl.close()
  return answer === "y" || answer === "yes"
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  if (argv.includes("--help")) {
    output.write("npm run commons:relabel -- --evidence volunteer --spend-cap 2 [--dry-run] [--yes]\n")
    return 0
  }
  const evidence = (flag(argv, "--evidence") ?? "volunteer") as EvidenceType
  const dryRun = argv.includes("--dry-run")
  const yes = argv.includes("--yes") || process.env.QUICKSTART_CONFIRM === "yes"
  const capRaw = flag(argv, "--spend-cap") || process.env.SPEND_CAP_USD
  const capUsd = capRaw ? Number(capRaw) : null
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  assertLocalDatabaseUrl(url)
  const store = await postgresStore(url)
  const plan = await planRelabel(store, evidence, process.env.APP_JUDGE_MODEL ?? null)
  const estimate = `Answers: ${plan.answers}\nWorst-case judge cost: $${plan.worstCaseUsd.toFixed(4)}\nSpend cap: ${capUsd ?? "none"}`
  let confirmed = dryRun || yes
  if (!dryRun && !yes) confirmed = await confirm(estimate)
  else output.write(`${estimate}\n`)
  if (!dryRun && !confirmed) {
    await store.close()
    return 2
  }
  const apiKey = process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY
  if (!dryRun && !apiKey) throw new Error("No judge key is set. Nothing was called.")
  const result = await relabelStoredAnswers({
    store,
    evidenceType: evidence,
    dryRun,
    confirmed,
    capUsd,
    judge: { apiKey: apiKey ?? "unused", model: process.env.APP_JUDGE_MODEL },
  })
  output.write(`${result.status}: labelled ${result.labelled}\n`)
  await store.close()
  return 0
}

main().then((code) => process.exit(code)).catch((error) => {
  console.error(error instanceof Error ? error.message : "Relabel failed")
  process.exit(1)
})
