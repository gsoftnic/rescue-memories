import { cookies } from "next/headers";
import { PrismaClient } from "@prisma/client";
import { createAltarService, createPrismaAltarRepository, type Altar } from "@/server/altars";
import { getSession } from "@/server/auth";
import { NotFoundError } from "@/server/shared/errors";

/** Shares the global client with the auth store so only one connection pool exists. */
function db(): PrismaClient {
  const g = globalThis as unknown as { __prisma?: PrismaClient };
  g.__prisma ??= new PrismaClient();
  return g.__prisma;
}

export function altarService() {
  return createAltarService(createPrismaAltarRepository(db()));
}

/** The acting user comes only from the session cookie. */
export async function currentUserId(): Promise<string | null> {
  const jar = await cookies();
  const session = await getSession({ headers: new Headers({ cookie: jar.toString() }) });
  return session?.userId ?? null;
}

export interface NicheData {
  id: string;
  name: string;
  birthDate: Date | null;
  deathDate: Date | null;
  /** Signed portrait URL. Null renders the placeholder. */
  portraitUrl: string | null;
}

export async function loadAltar(userId: string): Promise<Altar | null> {
  try {
    return await altarService().getAltarForUser(userId);
  } catch (e) {
    if (e instanceof NotFoundError) return null;
    throw e;
  }
}

/** Read-only list of the Altar's Memorials, oldest first. Caller has already resolved the owned Altar. */
export async function loadNiches(altarId: string, userId: string): Promise<NicheData[]> {
  const rows = await db().memorial.findMany({
    where: { altarId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, birthDate: true, deathDate: true, portraitId: true },
  });
  return Promise.all(
    rows.map(async ({ portraitId, ...r }) => ({ ...r, portraitUrl: await portraitSignedUrl(userId, portraitId) })),
  );
}

/** Signed download URL for a set portrait (Req 4.7). Null when unset or unavailable, so the placeholder shows. */
async function portraitSignedUrl(userId: string, portraitId: string | null): Promise<string | null> {
  if (!portraitId) return null;
  try {
    const { getMediaService } = await import("@/server/media");
    const media = await getMediaService();
    return (await media.createDownloadUrl(userId, portraitId)).url;
  } catch {
    return null;
  }
}
