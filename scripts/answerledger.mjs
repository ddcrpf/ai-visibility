#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const tsx = require.resolve("tsx/cli")
const script = fileURLToPath(new URL("./quickstart.ts", import.meta.url))
const result = spawnSync(process.execPath, [tsx, script, ...process.argv.slice(2)], { stdio: "inherit" })
process.exit(result.status ?? 1)
