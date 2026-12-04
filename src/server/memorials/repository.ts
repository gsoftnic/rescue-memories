import type { PrismaClient } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import type { OwnershipRepository } from "../shared/repositories/types";

export interface MemorialRecord {
  id: string;
  altarId: string;
  name: string;
  birthDate: Date | null;
  deathDate: Date | null;
  portraitId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemorialFields {
  name: string;
  birthDate: Date | null;
  deathDate: Date | null;
}

/** Persistence used by the Memorial service. Ownership lookups come from OwnershipRepository. */
export interface MemorialRepository extends OwnershipRepository {
  getMemorial(memorialId: string): Promise<MemorialRecord | null>;
  insertMemorial(altarId: string, fields: MemorialFields): Promise<MemorialRecord>;
  updateMemorialFields(memorialId: string, fields: MemorialFields): Promise<MemorialRecord>;
  updatePortrait(memorialId: string, photographId: string): Promise<MemorialRecord>;
}

const select = {
  id: true,
  altarId: true,
  name: true,
  birthDate: true,
  deathDate: true,
  portraitId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function createPrismaMemorialRepository(db: PrismaClient): MemorialRepository {
  return {
    ...createPrismaOwnershipRepository(db),
    getMemorial: (id) => db.memorial.findUnique({ where: { id }, select }),
    insertMemorial: (altarId, fields) => db.memorial.create({ data: { altarId, ...fields }, select }),
    updateMemorialFields: (id, fields) => db.memorial.update({ where: { id }, data: fields, select }),
    updatePortrait: (id, photographId) => db.memorial.update({ where: { id }, data: { portraitId: photographId }, select }),
  };
}
