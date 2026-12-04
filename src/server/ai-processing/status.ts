import type { PrismaClient } from "@prisma/client";
import type { JobState, UploadState } from "@/components/processing/processing-state";
import { NotFoundError } from "../shared/errors";
import { requireOwnedRecord } from "../shared/ownership";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";

/** Label inputs for one Photograph (Req 12.1, 6.10-6.12). Read-only. */
export interface PhotographStatus {
  photographId: string;
  uploadStatus: UploadState;
  jobStatus: JobState | null;
  latestJobId: string | null;
  pendingReviewCount: number;
  confirmedMemoryCount: number;
  /** Only present once the latest job is Completed (Req 12.3, 12.4). */
  description: string | null;
}

/** Ownership-checked; unowned and missing photographs both throw NotFoundError. */
export async function getPhotographStatus(
  db: PrismaClient,
  userId: string,
  photographId: string,
): Promise<PhotographStatus> {
  await requireOwnedRecord(createPrismaOwnershipRepository(db), userId, "photograph", photographId);
  const photo = await db.photograph.findUnique({
    where: { id: photographId },
    select: {
      status: true,
      description: true,
      jobs: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true } },
    },
  });
  if (!photo) throw new NotFoundError();
  const [pendingSuggestions, pendingMemories, confirmedMemoryCount] = await Promise.all([
    db.memorySuggestion.count({ where: { photographId, reviewStatus: "PENDING_REVIEW" } }),
    db.memory.count({ where: { photographId, reviewStatus: "PENDING_REVIEW" } }),
    db.memory.count({ where: { photographId, reviewStatus: "CONFIRMED" } }),
  ]);
  const job = photo.jobs[0] ?? null;
  return {
    photographId,
    uploadStatus: photo.status,
    jobStatus: job?.status ?? null,
    latestJobId: job?.id ?? null,
    pendingReviewCount: pendingSuggestions + pendingMemories,
    confirmedMemoryCount,
    description: job?.status === "COMPLETED" ? photo.description : null,
  };
}
