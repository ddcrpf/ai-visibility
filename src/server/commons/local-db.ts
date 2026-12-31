const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"])

export function assertLocalDatabaseUrl(url: string, env: Partial<Record<string, string | undefined>> = process.env): void {
  let host = ""
  try {
    host = new URL(url).hostname
  } catch {
    throw new Error("DATABASE_URL is not a valid URL")
  }
  if (LOCAL_HOSTS.has(host)) return
  if (env.COMMONS_ALLOW_REMOTE_DB === "true") return
  throw new Error("Refusing a non-local database host. Use localhost, or set COMMONS_ALLOW_REMOTE_DB=true.")
}
