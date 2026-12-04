import { getSession } from "@/server/auth";
import { getPhotographStatus } from "@/server/ai-processing/status";
import { db } from "@/server/shared/db";
import { UnauthenticatedError, toHttpResponse } from "@/server/shared/errors";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const session = await getSession(req);
    if (!session) throw new UnauthenticatedError();
    const { id } = await ctx.params;
    const status = await getPhotographStatus(db, session.userId, id);
    return Response.json(status, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return toHttpResponse(e);
  }
}
