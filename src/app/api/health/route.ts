import { db } from "@/server/shared/db";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/** Public liveness/readiness check. Returns no internal details on failure. */
export async function GET(): Promise<Response> {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { status: 200, headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
