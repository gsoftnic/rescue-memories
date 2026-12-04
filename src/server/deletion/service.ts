import { AppError, NotFoundError } from "../shared/errors";
import { requireOwnedAltar, requireOwnedMemorial, requireOwnedRecord } from "../shared/ownership";
import type { StorageClient } from "../storage/types";
import type { DeletionRepository } from "./repository";

/** Retry policy for failed Media_Store deletes (Req 14.4, 14.5). */
export const MEDIA_DELETION_RETRY_INTERVAL_MS = 60_000;
export const MEDIA_DELETION_MAX_RETRIES = 5;

/** The deletion did not complete. Existing data is unchanged (Req 4.12). */
export class DeletionFailedError extends AppError {
  readonly userMessage = "The deletion failed. Nothing was removed.";
  constructor() {
    super("Deletion failed");
  }
}

export type DeletePhotographResult =
  | { status: "deleted" }
  /** A confirmed Memory derives from the Photograph; ask the User, then call again with a decision (Req 14.8). */
  | { status: "decision_required"; confirmedMemoryCount: number };

export interface DeletionService {
  deleteMemorial(userId: string, memorialId: string): Promise<void>;
  deleteAltar(userId: string, altarId: string): Promise<void>;
  deletePhotograph(
    userId: string,
    photographId: string,
    options?: { keepOrphanedMemory?: boolean },
  ): Promise<DeletePhotographResult>;
  deleteAccount(userId: string): Promise<void>;
}

export interface DeletionServiceDeps {
  repo: DeletionRepository;
  storage: StorageClient;
}

/**
 * Order that keeps data unchanged on failure: ownership check, then Media_Store deletes, then
 * one atomic database transaction. If any object fails to delete, the database is not touched,
 * the failed keys go on the retry list, and the caller gets DeletionFailedError. Deleting an
 * object that is already gone is a no-op, so the User can safely repeat the deletion.
 */
export function createDeletionService(deps: DeletionServiceDeps): DeletionService {
  const { repo, storage } = deps;

  async function deleteObjectsOrRecord(keys: string[], altarId: string | null): Promise<void> {
    const failed: string[] = [];
    for (const key of keys) {
      try {
        await storage.deleteObject(key);
      } catch {
        failed.push(key);
      }
    }
    if (failed.length === 0) return;
    try {
      await repo.recordMediaDeletionFailures(failed, altarId);
    } catch {
      // The deletion still fails; the User can repeat it.
    }
    throw new DeletionFailedError();
  }

  async function commit(run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new DeletionFailedError();
    }
  }

  return {
    async deleteMemorial(userId, memorialId) {
      const memorial = await requireOwnedMemorial(repo, userId, memorialId);
      const keys = await repo.listMemorialStorageKeys(memorialId);
      await deleteObjectsOrRecord(keys, memorial.altarId);
      await commit(() => repo.deleteMemorialRecords(memorialId));
    },

    async deleteAltar(userId, altarId) {
      await requireOwnedAltar(repo, userId, altarId);
      const keys = await repo.listAltarStorageKeys(altarId);
      await deleteObjectsOrRecord(keys, altarId);
      await commit(() => repo.deleteAltarRecords(altarId));
    },

    async deletePhotograph(userId, photographId, options) {
      const memorial = await requireOwnedRecord(repo, userId, "photograph", photographId);
      const photograph = await repo.findPhotograph(photographId);
      if (!photograph) throw new NotFoundError();

      const confirmedMemoryCount = await repo.countConfirmedMemoriesForPhotograph(photographId);
      const decided = options?.keepOrphanedMemory !== undefined;
      if (confirmedMemoryCount > 0 && !decided) {
        return { status: "decision_required", confirmedMemoryCount };
      }

      await deleteObjectsOrRecord([photograph.storageKey], memorial.altarId);
      await commit(() => repo.deletePhotographRecords(photographId, options?.keepOrphanedMemory ? "keep" : "delete"));
      return { status: "deleted" };
    },

    async deleteAccount(userId) {
      const altarId = await repo.findAltarIdForOwner(userId);
      const keys = altarId ? await repo.listAltarStorageKeys(altarId) : [];
      await deleteObjectsOrRecord(keys, altarId);
      await commit(() => repo.deleteAccountRecords(userId));
    },
  };
}

export interface MediaDeletionRetryResult {
  /** Objects deleted on this tick. */
  deleted: number;
  /** Retries that failed again and will be tried later. */
  failed: number;
  /** Retries that failed for the 5th time. They are now incomplete and stay on the list. */
  incomplete: number;
}

/**
 * Called by the job runner poller on each tick (task 6.7). Retries each failed Media_Store delete
 * once its 60 s interval has passed, up to 5 retries. After the 5th failure the record stays on
 * the list with attempts = 5, which means "deletion incomplete" and is no longer retried (Req 14.5).
 */
export async function processMediaDeletionRetries(
  now: Date,
  deps?: DeletionServiceDeps,
): Promise<MediaDeletionRetryResult> {
  const { repo, storage } = deps ?? (await (await import("./default")).getDeletionDeps());
  const result: MediaDeletionRetryResult = { deleted: 0, failed: 0, incomplete: 0 };
  const due = await repo.listDueMediaDeletionRetries(now, MEDIA_DELETION_RETRY_INTERVAL_MS, MEDIA_DELETION_MAX_RETRIES);

  for (const retry of due) {
    try {
      await storage.deleteObject(retry.storageKey);
      await repo.removeMediaDeletionRetry(retry.id);
      result.deleted += 1;
    } catch {
      await repo.markMediaDeletionRetryAttempt(retry.id, now);
      if (retry.attempts + 1 >= MEDIA_DELETION_MAX_RETRIES) result.incomplete += 1;
      else result.failed += 1;
    }
  }
  return result;
}

/** A failure is incomplete once all retries are used (Req 14.5). */
export function isDeletionIncomplete(retry: { attempts: number }): boolean {
  return retry.attempts >= MEDIA_DELETION_MAX_RETRIES;
}
