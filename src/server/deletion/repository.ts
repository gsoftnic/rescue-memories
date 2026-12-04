import type { OwnershipRepository } from "../shared/repositories/types";

export interface PhotographInfo {
  id: string;
  memorialId: string;
  storageKey: string;
}

export interface MediaDeletionRetryRecord {
  id: string;
  storageKey: string;
  altarId: string | null;
  attempts: number;
  lastAttempt: Date | null;
  createdAt: Date;
}

/** What to do with Family_Confirmed Memories that derive from a deleted Photograph (Req 14.8). */
export type ConfirmedMemoryDecision = "keep" | "delete";

/**
 * Persistence for the Deletion service. The `delete*Records` methods are each atomic:
 * they cancel unfinished Processing_Jobs and remove all rows in one transaction, so a
 * failure leaves the data unchanged (Req 4.12).
 */
export interface DeletionRepository extends OwnershipRepository {
  findAltarIdForOwner(userId: string): Promise<string | null>;
  findPhotograph(photographId: string): Promise<PhotographInfo | null>;

  listMemorialStorageKeys(memorialId: string): Promise<string[]>;
  listAltarStorageKeys(altarId: string): Promise<string[]>;
  /** Confirmed Memories whose source is this Photograph. */
  countConfirmedMemoriesForPhotograph(photographId: string): Promise<number>;

  deleteMemorialRecords(memorialId: string): Promise<void>;
  deleteAltarRecords(altarId: string): Promise<void>;
  /** Deletes the User, their Altar, and everything under it. */
  deleteAccountRecords(userId: string): Promise<void>;
  /**
   * Deletes the Photograph, its jobs, and its unconfirmed suggestions. Confirmed Memories
   * are deleted, or kept with their source cleared (marked removed).
   */
  deletePhotographRecords(photographId: string, decision: ConfirmedMemoryDecision): Promise<void>;

  /** Records keys whose S3 delete failed. A key that is already recorded is not duplicated. */
  recordMediaDeletionFailures(storageKeys: string[], altarId: string | null): Promise<void>;
  /** Records with attempts < maxAttempts whose last attempt (or creation) is at least `intervalMs` before `now`. */
  listDueMediaDeletionRetries(now: Date, intervalMs: number, maxAttempts: number): Promise<MediaDeletionRetryRecord[]>;
  markMediaDeletionRetryAttempt(id: string, now: Date): Promise<void>;
  removeMediaDeletionRetry(id: string): Promise<void>;
  /** All unresolved failures, optionally for one Altar, so the UI can keep showing them (Req 14.4, 14.5). */
  listMediaDeletionFailures(altarId?: string): Promise<MediaDeletionRetryRecord[]>;
}
