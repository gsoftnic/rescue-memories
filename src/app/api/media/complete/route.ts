import { getSession } from "@/server/auth";
import { getMediaService } from "@/server/media";
import { UnauthenticatedError, ValidationError, toHttpResponse } from "@/server/shared/errors";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await getSession(req);
    if (!session) throw new UnauthenticatedError();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.photographId !== "string") {
      throw new ValidationError("photographId", "Photograph is required.");
    }
    const media = await getMediaService();
    return Response.json(await media.completeUpload(session.userId, body.photographId));
  } catch (e) {
    return toHttpResponse(e);
  }
}
