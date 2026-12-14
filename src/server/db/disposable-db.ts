import { execFile as execFileCallback, spawn } from "node:child_process"
import { promisify } from "node:util"
import { readdir, readFile } from "node:fs/promises"
import { dirname, join } from "node:path"

const execFile = promisify(execFileCallback)
const container = "supabase_db_AI_VISIBILITY"
const projectName = "AI_VISIBILITY"
const hostPort = 54322
const projectRoot = process.cwd()

export function psql(input: string, database: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", database, "-X", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "pipe", "pipe"] })
    let stdout = ""
    let stderr = ""
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
    child.on("error", reject)
    child.on("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(`psql exited ${code}: ${stderr}`)))
    child.stdin.end(input)
  })
}

/** This checkout plus, for a git worktree, the main checkout whose Supabase project the worktree shares. */
async function checkoutRoots(): Promise<string[]> {
  const common = await execFile("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: projectRoot })
  return [projectRoot, dirname(common.stdout.trim())]
}

/** Throws unless the Docker container belongs to this checkout's (or its main checkout's) Supabase project. */
export async function assertProjectContainerOwnership(): Promise<void> {
  const labels = await execFile("docker", ["inspect", "--format", "{{json .Config.Labels}}", container])
  const ownership = JSON.parse(labels.stdout) as Record<string, string>
  const roots = await checkoutRoots()
  if (ownership["com.supabase.cli.project"] !== projectName || !roots.includes(ownership["com.supabase.cli.workdir"])) {
    throw new Error(`Container ${container} does not belong to this project checkout`)
  }
}

const DISPOSABLE_NAME = /^(fp_|n1_|m[0-9]+_|m[0-9]+task)[a-z0-9_]+$/
const PROTECTED_NAMES = new Set(["postgres", "fp_mission_20261025"])

/** Throws unless `name` is a disposable test database name; the registered databases are always refused. */
export function assertDisposableName(name: string): void {
  if (PROTECTED_NAMES.has(name) || name.length > 63 || !DISPOSABLE_NAME.test(name)) {
    throw new Error("Refusing a database name that is not a disposable test database")
  }
}

export function disposableConnectionString(name: string): string {
  return `postgresql://postgres:postgres@127.0.0.1:${hostPort}/${name}`
}

/** Creates a NEW database and replays every migration into it. */
export async function createMigratedDatabase(name: string): Promise<string> {
  assertDisposableName(name)
  await execFile("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `create database ${name}`])
  await psql("create schema extensions; create extension pgcrypto with schema extensions;", name)
  const root = join(projectRoot, "supabase", "migrations")
  for (const file of (await readdir(root)).filter((entry) => entry.endsWith(".sql")).sort()) {
    await psql(await readFile(join(root, file), "utf8"), name)
  }
  return disposableConnectionString(name)
}

export async function dropDatabase(name: string): Promise<void> {
  assertDisposableName(name)
  await execFile("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `drop database ${name}`])
}

export function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}
