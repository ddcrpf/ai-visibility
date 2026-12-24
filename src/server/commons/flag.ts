export function commonsEnabled(env: Partial<Record<string, string | undefined>> = process.env): boolean {
  return env.APP_COMMONS === "true"
}
