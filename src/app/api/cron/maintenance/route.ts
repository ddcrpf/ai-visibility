import { runMaintenanceOnce } from "@/server/worker/maintenance-once"

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const header = request.headers.get("authorization")
  if (!secret || header !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 })
  try {
    const result = await runMaintenanceOnce()
    return Response.json(result)
  } catch {
    console.error("maintenance cron failed")
    return new Response("unavailable", { status: 500 })
  }
}
