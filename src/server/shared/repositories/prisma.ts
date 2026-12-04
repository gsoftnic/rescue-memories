import type { PrismaClient } from "@prisma/client";
import type { AltarRef, MemorialRef, OwnershipRepository, RecordKind } from "./types";

export function createPrismaOwnershipRepository(db: PrismaClient): OwnershipRepository {
  return {
    async findAltar(altarId: string): Promise<AltarRef | null> {
      return db.altar.findUnique({ where: { id: altarId }, select: { id: true, ownerId: true } });
    },

    async findMemorial(memorialId: string): Promise<MemorialRef | null> {
      return db.memorial.findUnique({ where: { id: memorialId }, select: { id: true, altarId: true } });
    },

    async findRecordMemorialId(kind: RecordKind, recordId: string): Promise<string | null> {
      switch (kind) {
        case "photograph":
          return (await db.photograph.findUnique({ where: { id: recordId }, select: { memorialId: true } }))?.memorialId ?? null;
        case "memory":
          return (await db.memory.findUnique({ where: { id: recordId }, select: { memorialId: true } }))?.memorialId ?? null;
        case "question":
          return (await db.contextualQuestion.findUnique({ where: { id: recordId }, select: { memorialId: true } }))?.memorialId ?? null;
        case "suggestion":
          return (
            (await db.memorySuggestion.findUnique({
              where: { id: recordId },
              select: { photograph: { select: { memorialId: true } } },
            }))?.photograph.memorialId ?? null
          );
        case "job":
          return (
            (await db.processingJob.findUnique({
              where: { id: recordId },
              select: { photograph: { select: { memorialId: true } } },
            }))?.photograph.memorialId ?? null
          );
      }
    },
  };
}
