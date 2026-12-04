import type { Prisma, PrismaClient } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import type { DeletionRepository } from "./repository";

type Tx = Prisma.TransactionClient;

/** Marks unfinished jobs as cancelled so a running job stops writing results (Req 14.2). */
async function cancelJobs(tx: Tx, photographWhere: Prisma.PhotographWhereInput): Promise<void> {
  await tx.processingJob.updateMany({
    where: { status: { in: ["PENDING", "PROCESSING"] }, photograph: photographWhere },
    data: { status: "FAILED", errorMessage: "cancelled", completedAt: new Date() },
  });
}

export function createPrismaDeletionRepository(db: PrismaClient): DeletionRepository {
  const ownership = createPrismaOwnershipRepository(db);

  return {
    ...ownership,

    async findAltarIdForOwner(userId) {
      const altar = await db.altar.findUnique({ where: { ownerId: userId }, select: { id: true } });
      return altar?.id ?? null;
    },

    async findPhotograph(photographId) {
      return db.photograph.findUnique({
        where: { id: photographId },
        select: { id: true, memorialId: true, storageKey: true },
      });
    },

    async listMemorialStorageKeys(memorialId) {
      const rows = await db.photograph.findMany({ where: { memorialId }, select: { storageKey: true } });
      return rows.map((r) => r.storageKey);
    },

    async listAltarStorageKeys(altarId) {
      const rows = await db.photograph.findMany({
        where: { memorial: { altarId } },
        select: { storageKey: true },
      });
      return rows.map((r) => r.storageKey);
    },

    async countConfirmedMemoriesForPhotograph(photographId) {
      return db.memory.count({ where: { photographId, reviewStatus: "CONFIRMED" } });
    },

    async deleteMemorialRecords(memorialId) {
      await db.$transaction(async (tx) => {
        await cancelJobs(tx, { memorialId });
        await tx.memorial.update({ where: { id: memorialId }, data: { portraitId: null } });
        await tx.memorial.delete({ where: { id: memorialId } });
      });
    },

    async deleteAltarRecords(altarId) {
      await db.$transaction(async (tx) => {
        await cancelJobs(tx, { memorial: { altarId } });
        await tx.memorial.updateMany({ where: { altarId }, data: { portraitId: null } });
        await tx.altar.delete({ where: { id: altarId } });
      });
    },

    async deleteAccountRecords(userId) {
      await db.$transaction(async (tx) => {
        await cancelJobs(tx, { memorial: { altar: { ownerId: userId } } });
        await tx.memorial.updateMany({ where: { altar: { ownerId: userId } }, data: { portraitId: null } });
        await tx.user.delete({ where: { id: userId } });
      });
    },

    async deletePhotographRecords(photographId, decision) {
      await db.$transaction(async (tx) => {
        await cancelJobs(tx, { id: photographId });
        if (decision === "delete") {
          await tx.memory.deleteMany({ where: { photographId, reviewStatus: "CONFIRMED" } });
        }
        // Remaining Memories lose their source via the SetNull relation: the source is "removed".
        await tx.memorial.updateMany({ where: { portraitId: photographId }, data: { portraitId: null } });
        await tx.memorySuggestion.deleteMany({ where: { photographId } });
        await tx.photograph.delete({ where: { id: photographId } });
      });
    },

    async recordMediaDeletionFailures(storageKeys, altarId) {
      for (const storageKey of storageKeys) {
        const existing = await db.mediaDeletionRetry.findFirst({ where: { storageKey }, select: { id: true } });
        if (!existing) await db.mediaDeletionRetry.create({ data: { storageKey, altarId } });
      }
    },

    async listDueMediaDeletionRetries(now, intervalMs, maxAttempts) {
      const cutoff = new Date(now.getTime() - intervalMs);
      return db.mediaDeletionRetry.findMany({
        where: {
          attempts: { lt: maxAttempts },
          OR: [{ lastAttempt: { lte: cutoff } }, { lastAttempt: null, createdAt: { lte: cutoff } }],
        },
        orderBy: { createdAt: "asc" },
      });
    },

    async markMediaDeletionRetryAttempt(id, now) {
      await db.mediaDeletionRetry.update({ where: { id }, data: { attempts: { increment: 1 }, lastAttempt: now } });
    },

    async removeMediaDeletionRetry(id) {
      await db.mediaDeletionRetry.deleteMany({ where: { id } });
    },

    async listMediaDeletionFailures(altarId) {
      return db.mediaDeletionRetry.findMany({
        where: altarId ? { altarId } : undefined,
        orderBy: { createdAt: "asc" },
      });
    },
  };
}
