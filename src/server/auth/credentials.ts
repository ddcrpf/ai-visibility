const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type Credentials = { email: string; password: string }
export type SignUpInput = Credentials & { workspaceName: string }

export function parseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null
  const email = value.trim().toLowerCase()
  if (email.length > 120 || !EMAIL.test(email)) return null
  return email
}

export function parsePassword(value: unknown): string | null {
  if (typeof value !== "string") return null
  if (value.length < 8 || value.length > 72) return null
  return value
}

export function parseWorkspaceName(value: unknown): string | null {
  if (typeof value !== "string") return null
  const name = value.trim().replace(/\s+/g, " ")
  if (name.length < 1 || name.length > 80) return null
  return name
}

/** Same-origin path only. Anything else falls back, so a sign-in form cannot redirect off the site. */
export function safeNextPath(value: unknown, fallback = "/overview"): string {
  if (typeof value !== "string") return fallback
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://")) return fallback
  return value
}

export function parseCredentials(email: unknown, password: unknown): Credentials | null {
  const parsedEmail = parseEmail(email)
  const parsedPassword = parsePassword(password)
  if (!parsedEmail || !parsedPassword) return null
  return { email: parsedEmail, password: parsedPassword }
}

export function parseSignUp(workspaceName: unknown, email: unknown, password: unknown): SignUpInput | null {
  const name = parseWorkspaceName(workspaceName)
  const credentials = parseCredentials(email, password)
  if (!name || !credentials) return null
  return { workspaceName: name, ...credentials }
}

export function parseAccessRequest(email: unknown, company: unknown): { email: string; company: string } | null {
  const parsedEmail = parseEmail(email)
  const parsedCompany = parseWorkspaceName(company)
  if (!parsedEmail || !parsedCompany) return null
  return { email: parsedEmail, company: parsedCompany }
}
