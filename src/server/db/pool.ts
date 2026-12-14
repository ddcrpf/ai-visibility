import { Pool, type PoolClient, type PoolConfig } from "pg"

import { SUPABASE_ROOT_CA } from "./supabase-ca"

let pool: Pool | undefined

/** An idle client losing its connection must not crash the process; the message never carries connection details. */
function logIdleClientError(): void {
  console.error("database pool: idle client error; the client was discarded")
}

/**
 * A Supabase database host (direct or pooler) is verified against Supabase's root CA. The connection string keeps its
 * sslmode for every other host; for Supabase it is dropped, because pg would otherwise let it override the explicit
 * ssl object. Verification stays on (rejectUnauthorized), only the trusted CA is added.
 */
export function poolConfigFor(connectionString: string): PoolConfig {
  let url: URL
  try {
    url = new URL(connectionString)
  } catch {
    return { connectionString, max: 10 }
  }
  if (!/\.supabase\.(com|co)$/i.test(url.hostname)) return { connectionString, max: 10 }
  url.searchParams.delete("sslmode")
  return { connectionString: url.toString(), ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true }, max: 10 }
}

export function getPool(): Pool {
  if (pool) return pool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error("DATABASE_URL is not set")
  pool = new Pool(poolConfigFor(connectionString))
  pool.on("error", logIdleClientError)
  return pool
}

/** Rolls back and destroys the client (release(error)) so a broken connection never returns to the pool. */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  source: Pick<Pool, "connect"> = getPool(),
): Promise<T> {
  const client = await source.connect()
  let failure: Error | undefined
  try {
    await client.query("begin")
    const result = await fn(client)
    await client.query("commit")
    return result
  } catch (error) {
    failure = error instanceof Error ? error : new Error("transaction failed")
    await client.query("rollback").catch(() => undefined)
    throw error
  } finally {
    client.release(failure)
  }
}
