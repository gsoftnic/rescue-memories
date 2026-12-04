import { db } from "@/server/shared/db";
import { createMemorialService, createPrismaMemorialRepository, type MemorialRecord } from "@/server/memorials";
import { NotFoundError } from "@/server/shared/errors";
import { getPhotographStatus, type PhotographStatus } from "@/server/ai-processing/status";
import type { Provenance } from "@/components/provenance/provenance";
import { currentUserId, loadAltar } from "../altar/data";

export { currentUserId, loadAltar };

export function memorialService() {
  return createMemorialService({ repo: createPrismaMemorialRepository(db) });
}

export interface PhotoItem {
  id: string;
  createdAt: Date;
  description: string | null;
  /** Signed URL, or null when it cannot be issued (the UI shows a placeholder). */
  url: string | null;
  /** Label inputs at render time; the card then polls for changes. */
  status: PhotographStatus;
  /** True when the Photograph has a description, suggestions, questions, or memories to review. */
  hasReviewContent: boolean;
}

export interface MemorialMemory {
  id: string;
  photographId: string | null;
  text: string;
  provenance: Provenance;
  originalAiText: string | null;
  confirmed: boolean;
  /** The source Photograph was deleted and this Memory was kept (Req 14.8). */
  sourceRemoved: boolean;
}

export interface MemorialPageData {
  memorial: MemorialRecord;
  altarName: string;
  portraitUrl: string | null;
  photographs: PhotoItem[];
  /** Non-rejected Memories, confirmed first. */
  memories: MemorialMemory[];
  /** True until the User has completed an upload (drives the AI notice, Req 13.12). */
  isFirstUpload: boolean;
}

async function signedUrl(userId: string, photographId: string): Promise<string | null> {
  try {
    const { getMediaService } = await import("@/server/media");
    const media = await getMediaService();
    return (await media.createDownloadUrl(userId, photographId)).url;
  } catch {
    return null;
  }
}

/** Returns null for unowned and nonexistent Memorials alike (caller renders not-found). */
export async function loadMemorialPage(userId: string, memorialId: string): Promise<MemorialPageData | null> {
  let memorial: MemorialRecord;
  try {
    memorial = await memorialService().getMemorial(userId, memorialId);
  } catch (e) {
    if (e instanceof NotFoundError) return null;
    throw e;
  }
  const altar = await db.altar.findUnique({ where: { id: memorial.altarId }, select: { name: true } });
  const rows = await db.photograph.findMany({
    where: { memorialId, status: "AVAILABLE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, createdAt: true, description: true },
  });
  const [suggestionRows, questionRows, memoryRows] = await Promise.all([
    db.memorySuggestion.findMany({ where: { photograph: { memorialId } }, select: { photographId: true } }),
    db.contextualQuestion.findMany({
      where: { memorialId, status: { in: ["OPEN", "SKIPPED"] } },
      select: { photographId: true },
    }),
    db.memory.findMany({
      where: { memorialId, reviewStatus: { not: "REJECTED" } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        photographId: true,
        processingJobId: true,
        text: true,
        provenance: true,
        originalAiText: true,
        reviewStatus: true,
      },
    }),
  ]);
  const reviewable = new Set([...suggestionRows, ...questionRows, ...memoryRows].map((r) => r.photographId));
  const photographs: PhotoItem[] = await Promise.all(
    rows.map(async (r) => {
      const status = await getPhotographStatus(db, userId, r.id);
      return {
        ...r,
        url: await signedUrl(userId, r.id),
        status,
        hasReviewContent: status.description !== null || reviewable.has(r.id),
      };
    }),
  );
  const memories: MemorialMemory[] = memoryRows
    .map(({ reviewStatus, processingJobId, ...m }) => ({
      ...m,
      confirmed: reviewStatus === "CONFIRMED",
      // Memories made from an AI analysis carry its job id. With no Photograph left, the source was removed.
      sourceRemoved: m.photographId === null && processingJobId !== null,
    }))
    .sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
  const portraitUrl = memorial.portraitId ? (photographs.find((p) => p.id === memorial.portraitId)?.url ?? null) : null;
  const uploaded = await db.photograph.count({ where: { memorial: { altarId: memorial.altarId }, status: "AVAILABLE" } });
  return {
    memorial,
    altarName: altar?.name ?? "Your Altar",
    portraitUrl,
    photographs,
    memories,
    isFirstUpload: uploaded === 0,
  };
}
