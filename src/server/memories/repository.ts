import type { PrismaClient, Prisma } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import type { OwnershipRepository } from "../shared/repositories/types";

export type Provenance = "AI_GENERATED" | "FAMILY_PROVIDED" | "FAMILY_EDITED" | "FAMILY_CONFIRMED";
export type ReviewStatus = "PENDING_REVIEW" | "CONFIRMED" | "REJECTED";

export interface SuggestionRecord {
  id: string;
  photographId: string;
  memorialId: string;
  processingJobId: string | null;
  text: string;
  reviewStatus: ReviewStatus;
  aiModelId: string | null;
  aiPromptVersion: string | null;
  aiGeneratedAtUtc: Date | null;
}

export interface MemoryRecord {
  id: string;
  memorialId: string;
  photographId: string | null;
  sourceQuestionId: string | null;
  processingJobId: string | null;
  text: string;
  provenance: Provenance;
  reviewStatus: ReviewStatus;
  originalAiText: string | null;
  aiModelId: string | null;
  aiPromptVersion: string | null;
  aiGeneratedAtUtc: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemoryVersionRecord {
  id: string;
  memoryId: string;
  text: string;
  provenance: Provenance;
  createdAt: Date;
}

export type NewMemory = Omit<MemoryRecord, "id" | "createdAt" | "updatedAt">;

export interface MemoryPatch {
  text?: string;
  provenance?: Provenance;
  reviewStatus?: ReviewStatus;
}

export interface MemoryPrecondition {
  provenance: Provenance;
  reviewStatus: ReviewStatus;
}

/**
 * Persistence used by the Memory service. Multi-row operations are atomic, and each
 * one carries a precondition so a concurrent change makes it a no-op (returns null/false)
 * rather than overwriting state the user did not act on.
 */
export interface MemoryRepository extends OwnershipRepository {
  getSuggestion(suggestionId: string): Promise<SuggestionRecord | null>;
  getMemory(memoryId: string): Promise<MemoryRecord | null>;
  listVersions(memoryId: string): Promise<MemoryVersionRecord[]>;
  /** Moves a suggestion from one status to another. Returns false if it was not in `from`. */
  transitionSuggestion(suggestionId: string, from: ReviewStatus, to: ReviewStatus): Promise<boolean>;
  /** Atomically moves the suggestion `PENDING_REVIEW -> suggestionTo` and creates the Memory. Null if not pending. */
  createMemoryFromSuggestion(suggestionId: string, memory: NewMemory, suggestionTo: ReviewStatus): Promise<MemoryRecord | null>;
  insertMemory(memory: NewMemory): Promise<MemoryRecord>;
  /** Atomically appends a MemoryVersion of the current state, then applies the patch. Null if the precondition fails. */
  updateMemoryWithVersion(memoryId: string, expected: MemoryPrecondition, patch: MemoryPatch): Promise<MemoryRecord | null>;
}

const memorySelect = {
  id: true,
  memorialId: true,
  photographId: true,
  sourceQuestionId: true,
  processingJobId: true,
  text: true,
  provenance: true,
  reviewStatus: true,
  originalAiText: true,
  aiModelId: true,
  aiPromptVersion: true,
  aiGeneratedAtUtc: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function createPrismaMemoryRepository(db: PrismaClient): MemoryRepository {
  return {
    ...createPrismaOwnershipRepository(db),

    async getSuggestion(id) {
      const row = await db.memorySuggestion.findUnique({
        where: { id },
        select: {
          id: true,
          photographId: true,
          processingJobId: true,
          text: true,
          reviewStatus: true,
          photograph: { select: { memorialId: true } },
          processingJob: { select: { aiModelId: true, aiPromptVersion: true, aiGeneratedAtUtc: true } },
        },
      });
      if (!row) return null;
      return {
        id: row.id,
        photographId: row.photographId,
        memorialId: row.photograph.memorialId,
        processingJobId: row.processingJobId,
        text: row.text,
        reviewStatus: row.reviewStatus,
        aiModelId: row.processingJob?.aiModelId ?? null,
        aiPromptVersion: row.processingJob?.aiPromptVersion ?? null,
        aiGeneratedAtUtc: row.processingJob?.aiGeneratedAtUtc ?? null,
      };
    },

    getMemory: (id) => db.memory.findUnique({ where: { id }, select: memorySelect }),

    listVersions: (memoryId) =>
      db.memoryVersion.findMany({
        where: { memoryId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, memoryId: true, text: true, provenance: true, createdAt: true },
      }),

    async transitionSuggestion(id, from, to) {
      const res = await db.memorySuggestion.updateMany({ where: { id, reviewStatus: from }, data: { reviewStatus: to } });
      return res.count === 1;
    },

    createMemoryFromSuggestion(suggestionId, memory, suggestionTo) {
      return db.$transaction(async (tx: Prisma.TransactionClient) => {
        const moved = await tx.memorySuggestion.updateMany({
          where: { id: suggestionId, reviewStatus: "PENDING_REVIEW" },
          data: { reviewStatus: suggestionTo },
        });
        if (moved.count !== 1) return null;
        return tx.memory.create({ data: memory, select: memorySelect });
      });
    },

    insertMemory: (memory) => db.memory.create({ data: memory, select: memorySelect }),

    updateMemoryWithVersion(memoryId, expected, patch) {
      return db.$transaction(async (tx: Prisma.TransactionClient) => {
        const current = await tx.memory.findUnique({ where: { id: memoryId }, select: memorySelect });
        if (!current || current.provenance !== expected.provenance || current.reviewStatus !== expected.reviewStatus) {
          return null;
        }
        await tx.memoryVersion.create({
          data: { memoryId, text: current.text, provenance: current.provenance },
        });
        const res = await tx.memory.updateMany({
          where: { id: memoryId, provenance: expected.provenance, reviewStatus: expected.reviewStatus },
          data: patch,
        });
        if (res.count !== 1) throw new Error("concurrent_update"); // rolls back the version row
        return tx.memory.findUniqueOrThrow({ where: { id: memoryId }, select: memorySelect });
      });
    },
  };
}
