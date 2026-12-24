import { spawn } from "node:child_process"

import { postgresStore } from "../src/server/commons/store"
import { seedExampleIfEmpty } from "../src/server/commons/seed"
import { assertLocalDatabaseUrl } from "../src/server/commons/local-db"

const DEFAULT_URL = "postgresql://answerledger:answerledger@127.0.0.1:5432/answerledger"

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL || DEFAULT_URL
  assertLocalDatabaseUrl(databaseUrl)
  process.env.DATABASE_URL = databaseUrl
  process.env.APP_COMMONS = "true"
  const store = await postgresStore(databaseUrl)
  const seeded = await seedExampleIfEmpty(store)
  await store.close()
  process.stdout.write(`AnswerLedger shared answers\nDatabase ready. Example rows inserted: ${seeded}\nOpen http://127.0.0.1:3000/today\n`)
  const child = spawn("npx", ["next", "dev", "--hostname", "127.0.0.1", "--port", "3000"], {
    stdio: "inherit",
    env: process.env,
  })
  child.on("exit", (code) => process.exit(code ?? 0))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Could not start")
  process.exit(1)
})
