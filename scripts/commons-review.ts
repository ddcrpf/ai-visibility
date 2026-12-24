import { postgresStore } from "../src/server/commons/store"

async function main(): Promise<void> {
  if (process.env.APP_COMMONS_REVIEW !== "true") {
    throw new Error("Set APP_COMMONS_REVIEW=true to use the local review command.")
  }
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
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
  await store.close()
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Review failed")
  process.exit(1)
})
