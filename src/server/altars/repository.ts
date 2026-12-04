import { Prisma, type PrismaClient } from "@prisma/client";
import { UniqueOwnerViolation, type Altar, type AltarRepository } from "./service";

const select = { id: true, ownerId: true, name: true, createdAt: true, updatedAt: true } as const;

export function createPrismaAltarRepository(db: PrismaClient): AltarRepository {
  return {
    findAltar: (id) => db.altar.findUnique({ where: { id }, select: { id: true, ownerId: true } }),
    findByOwner: (ownerId): Promise<Altar | null> => db.altar.findUnique({ where: { ownerId }, select }),
    async insert(ownerId, name) {
      try {
        return await db.altar.create({ data: { ownerId, name }, select });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new UniqueOwnerViolation();
        throw e;
      }
    },
    updateName: (id, name) => db.altar.update({ where: { id }, data: { name }, select }),
  };
}
