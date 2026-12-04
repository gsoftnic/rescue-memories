import { getSession } from "@/server/auth";
import { retryJob } from "@/server/ai-processing/jobs";
import { consumeSensitiveActionQuota } from "@/server/privacy";
import { UnauthenticatedError, toHttpResponse } from "@/server/shared/errors";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ jobId: string }> }): Promise<Response> {
  try {
    const session = await getSession(req);
    if (!session) throw new UnauthenticatedError();
    consumeSensitiveActionQuota(session.userId);
    const { jobId } = await ctx.params;
    const job = await retryJob(session.userId, jobId);
    return Response.json({ id: job.id, photographId: job.photographId, status: job.status });
  } catch (e) {
    return toHttpResponse(e);
  }
}
