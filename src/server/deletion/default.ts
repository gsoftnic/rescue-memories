import { createS3Storage } from "../storage/s3-storage";
import { createPrismaDeletionRepository } from "./repository-prisma";
import { createDeletionService, processMediaDeletionRetries, type DeletionService, type MediaDeletionRetryResult } from "./service";

let deps: Awaited<ReturnType<typeof buildDeps>> | undefined;
let service: DeletionService | undefined;

async function buildDeps() {
  const { db } = await import("../shared/db");
  return { repo: createPrismaDeletionRepository(db), storage: createS3Storage() };
}

export async function getDeletionDeps() {
  return (deps ??= await buildDeps());
}

/** Production wiring: Prisma + S3. Built lazily so importing this module needs no database or AWS config. */
export async function getDeletionService(): Promise<DeletionService> {
  return (service ??= createDeletionService(await getDeletionDeps()));
}

/** Hook point for the job runner poller: call once per tick. */
export async function runMediaDeletionRetries(now: Date = new Date()): Promise<MediaDeletionRetryResult> {
  return processMediaDeletionRetries(now, await getDeletionDeps());
}
