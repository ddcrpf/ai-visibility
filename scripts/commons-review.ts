import { postgresStore } from "../src/server/commons/store"
import { assertLocalDatabaseUrl } from "../src/server/commons/local-db"
import { approveBrandName, rejectBrandName } from "../src/server/commons/review"

async function main(): Promise<void> {
  if (process.env.APP_COMMONS_REVIEW !== "true") {
    throw new Error("Set APP_COMMONS_REVIEW=true to use the local review command.")
  }
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  assertLocalDatabaseUrl(url)
  const store = await postgresStore(url)
  const held = [
    ...(await store.list("example")),
    ...(await store.list("volunteer")),
    ...(await store.list("api")),
  ].filter((row) => row.moderationStatus === "held")
  process.stdout.write(`${held.length} held answers\n`)
  for (const row of held) {
    process.stdout.write(`${row.id}\t${row.evidenceType}\t${row.moderationReason}\t${row.cityName}\n`)
  }
  const accept = process.argv.includes("--accept") ? process.argv[process.argv.indexOf("--accept") + 1] : null
  if (accept) {
    await store.updateModeration(accept, "accepted", null)
    process.stdout.write(`Accepted ${accept}\n`)
  }
  const approveAt = process.argv.indexOf("--approve-name")
  if (approveAt >= 0) {
    const name = process.argv[approveAt + 1]
    const questionId = process.argv[approveAt + 2]
    if (!name || !questionId) throw new Error("Use --approve-name NAME QUESTION_ID")
    const updated = await approveBrandName(store, questionId, name)
    process.stdout.write(`Approved ${name} on ${updated} answers\n`)
  }
  const rejectAt = process.argv.indexOf("--reject-name")
  if (rejectAt >= 0) {
    const name = process.argv[rejectAt + 1]
    const questionId = process.argv[rejectAt + 2]
    if (!name || !questionId) throw new Error("Use --reject-name NAME QUESTION_ID")
    const updated = await rejectBrandName(store, questionId, name)
    process.stdout.write(`Rejected ${name} on ${updated} answers\n`)
  }
  await store.close()
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Review failed")
  process.exit(1)
})
