/**
 * Persistence interface used by shared authorization helpers.
 * Implemented by Prisma (production) and in-memory (tests). Lookups are by id only;
 * ownership is decided in `ownership.ts`, so both implementations behave identically.
 */

export type RecordKind = "photograph" | "memory" | "suggestion" | "question" | "job";

export interface AltarRef {
  id: string;
  ownerId: string;
}

export interface MemorialRef {
  id: string;
  altarId: string;
}

export interface OwnershipRepository {
  findAltar(altarId: string): Promise<AltarRef | null>;
  findMemorial(memorialId: string): Promise<MemorialRef | null>;
  /** Returns the id of the Memorial the record belongs to, or null if the record does not exist. */
  findRecordMemorialId(kind: RecordKind, recordId: string): Promise<string | null>;
}
