import type { PrismaClient } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import { createS3Storage } from "../storage/s3-storage";
import { createPrismaMediaRepository } from "./repository";
import { createMediaService, type MediaService } from "./service";

let service: MediaService | undefined;

/** Production wiring: Prisma + S3. Built lazily so importing this module needs no database or AWS config. */
export async function getMediaService(): Promise<MediaService> {
  if (service) return service;
  const { PrismaClient } = await import("@prisma/client");
  const g = globalThis as unknown as { __prisma?: PrismaClient };
  g.__prisma ??= new PrismaClient();
  const db = g.__prisma;
  service = createMediaService({
    repo: createPrismaMediaRepository(db),
    ownership: createPrismaOwnershipRepository(db),
    storage: createS3Storage(),
  });
  return service;
}
