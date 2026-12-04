import { getSession } from "@/server/auth";
import { getMediaService } from "@/server/media";
import { UnauthenticatedError, ValidationError, toHttpResponse } from "@/server/shared/errors";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await getSession(req);
    if (!session) throw new UnauthenticatedError();
    const photographId = new URL(req.url).searchParams.get("photographId");
    if (!photographId) throw new ValidationError("photographId", "Photograph is required.");
    const media = await getMediaService();
    return Response.json(await media.createDownloadUrl(session.userId, photographId), {
      headers: { "cache-control": "no-store" },
    });
  } catch (e) {
    return toHttpResponse(e);
  }
}
