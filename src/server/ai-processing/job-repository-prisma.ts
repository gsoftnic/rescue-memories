import type { PrismaClient, ProcessingJob } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import type { JobPatch, JobRecord, JobRepository, JobStatus, StoreResultInput, StoreResultOutcome } from "./job-repository";

type JobRow = ProcessingJob & { photograph: { memorialId: string } };

const include = { photograph: { select: { memorialId: true } } } as const;

function toRecord(row: JobRow): JobRecord {
  return {
    id: row.id,
    photographId: row.photographId,
    memorialId: row.photograph.memorialId,
    status: row.status,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    nextAttemptAt: row.nextAttemptAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    aiModelId: row.aiModelId,
    aiPromptVersion: row.aiPromptVersion,
    aiGeneratedAtUtc: row.aiGeneratedAtUtc,
  };
}

export function createPrismaJobRepository(db: PrismaClient): JobRepository {
  const ownership = createPrismaOwnershipRepository(db);

  return {
    ...ownership,

    async findJob(jobId) {
      const row = await db.processingJob.findUnique({ where: { id: jobId }, include });
      return row ? toRecord(row) : null;
    },

    async findActiveJobForPhotograph(photographId) {
      const row = await db.processingJob.findFirst({
        where: { photographId, status: { in: ["PENDING", "PROCESSING"] } },
        orderBy: { createdAt: "asc" },
        include,
      });
      return row ? toRecord(row) : null;
    },

    async insertJob(photographId) {
      const photo = await db.photograph.findUnique({ where: { id: photographId }, select: { id: true } });
      if (!photo) return null;
      const row = await db.processingJob.create({ data: { photographId }, include });
      return toRecord(row);
    },

    async claimNextPending(now) {
      // Optimistic claim: the conditional updateMany only succeeds for one caller.
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = await db.processingJob.findFirst({
          where: { status: "PENDING", OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
        if (!candidate) return null;
        const { count } = await db.processingJob.updateMany({
          where: { id: candidate.id, status: "PENDING" },
          data: { status: "PROCESSING", startedAt: now, nextAttemptAt: null },
        });
        if (count === 1) {
          const row = await db.processingJob.findUnique({ where: { id: candidate.id }, include });
          return row ? toRecord(row) : null;
        }
      }
      return null;
    },

    async listStaleProcessing(before) {
      const rows = await db.processingJob.findMany({
        where: { status: "PROCESSING", OR: [{ startedAt: null }, { startedAt: { lt: before } }] },
        include,
      });
      return rows.map(toRecord);
    },

    async transitionJob(jobId, from: readonly JobStatus[], patch: JobPatch) {
      const { count } = await db.processingJob.updateMany({
        where: { id: jobId, status: { in: [...from] } },
        data: patch,
      });
      if (count === 0) return null;
      const row = await db.processingJob.findUnique({ where: { id: jobId }, include });
      return row ? toRecord(row) : null;
    },

    async storeResult(input: StoreResultInput): Promise<StoreResultOutcome> {
      return db.$transaction(async (tx) => {
        // Claim completion first. If another call already completed the job, write nothing.
        const { count } = await tx.processingJob.updateMany({
          where: { id: input.jobId, status: "PROCESSING" },
          data: {
            status: "COMPLETED",
            completedAt: input.completedAt,
            errorMessage: null,
            nextAttemptAt: null,
            aiModelId: input.provenance.modelId,
            aiPromptVersion: input.provenance.promptVersion,
            aiGeneratedAtUtc: input.provenance.generatedAtUtc,
          },
        });
        if (count === 0) {
          const current = await tx.processingJob.findUnique({ where: { id: input.jobId }, select: { status: true } });
          return current?.status === "COMPLETED" ? "already_completed" : "not_processing";
        }

        await tx.photograph.update({
          where: { id: input.photographId },
          data: {
            description: input.description,
            descriptionModelId: input.provenance.modelId,
            descriptionPromptVersion: input.provenance.promptVersion,
            descriptionGeneratedAtUtc: input.provenance.generatedAtUtc,
          },
        });
        await tx.memorySuggestion.createMany({
          data: input.suggestions.map((text) => ({
            photographId: input.photographId,
            processingJobId: input.jobId,
            text,
            reviewStatus: "PENDING_REVIEW" as const,
          })),
        });
        await tx.contextualQuestion.createMany({
          data: input.questions.map((text) => ({
            memorialId: input.memorialId,
            photographId: input.photographId,
            text,
            status: "OPEN" as const,
          })),
        });
        return "stored";
      });
    },
  };
}
