import { getSession } from "@/server/auth";
import { getMediaService } from "@/server/media";
import { consumeSensitiveActionQuota } from "@/server/privacy";
import { UnauthenticatedError, ValidationError, toHttpResponse } from "@/server/shared/errors";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await getSession(req);
    if (!session) throw new UnauthenticatedError();
    consumeSensitiveActionQuota(session.userId);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.memorialId !== "string") throw new ValidationError("memorialId", "Memorial is required.");
    const media = await getMediaService();
    const result = await media.createUploadUrl(session.userId, body.memorialId, {
      mime: body.mime as string,
      size: body.size as number,
      fileName: typeof body.fileName === "string" ? body.fileName : undefined,
    });
    return Response.json(result);
  } catch (e) {
    return toHttpResponse(e);
  }
}
