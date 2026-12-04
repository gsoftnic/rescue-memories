import type { PrismaClient, UploadStatus } from "@prisma/client";
import { ConflictError } from "../shared/errors";
import type { MediaRepository, PhotographRecord, UploadStatusName } from "./service";

const STATUS_FROM_DB: Record<UploadStatus, UploadStatusName> = {
  UPLOADING: "Uploading",
  AVAILABLE: "Available",
  REJECTED: "Rejected",
};

const select = {
  id: true,
  memorialId: true,
  storageKey: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  rejectedReason: true,
} as const;

function toRecord(r: {
  id: string;
  memorialId: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  status: UploadStatus;
  rejectedReason: string | null;
}): PhotographRecord {
  return { ...r, status: STATUS_FROM_DB[r.status] };
}

const DUPLICATE_JOB_MESSAGE = "This photograph is already being processed.";

export function createPrismaMediaRepository(db: PrismaClient): MediaRepository {
  return {
    async insertPhotograph(p) {
      return toRecord(await db.photograph.create({ data: { ...p, status: "UPLOADING" }, select }));
    },

    async findPhotograph(id) {
      const r = await db.photograph.findUnique({ where: { id }, select });
      return r ? toRecord(r) : null;
    },

    async markRejected(id, reason, sizeBytes) {
      const res = await db.photograph.updateMany({
        where: { id, status: "UPLOADING" },
        data: { status: "REJECTED", rejectedReason: reason, sizeBytes },
      });
      return res.count === 1;
    },

    async markAvailableAndEnqueue(id, sizeBytes) {
      return db.$transaction(async (tx) => {
        const active = await tx.processingJob.count({
          where: { photographId: id, status: { in: ["PENDING", "PROCESSING"] } },
        });
        if (active > 0) throw new ConflictError(DUPLICATE_JOB_MESSAGE);
        const res = await tx.photograph.updateMany({
          where: { id, status: "UPLOADING" },
          data: { status: "AVAILABLE", sizeBytes },
        });
        if (res.count !== 1) return false;
        await tx.processingJob.create({ data: { photographId: id, status: "PENDING" } });
        return true;
      });
    },
  };
}

/** In-memory repository for tests. Tracks jobs so duplicate-job rules can be exercised. */
export class InMemoryMediaRepository implements MediaRepository {
  readonly photographs = new Map<string, PhotographRecord>();
  readonly jobs: Array<{ photographId: string; status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" }> = [];

  async insertPhotograph(p: Omit<PhotographRecord, "status" | "rejectedReason">) {
    const rec: PhotographRecord = { ...p, status: "Uploading", rejectedReason: null };
    this.photographs.set(rec.id, rec);
    return { ...rec };
  }
  async findPhotograph(id: string) {
    const r = this.photographs.get(id);
    return r ? { ...r } : null;
  }
  async markRejected(id: string, reason: string, sizeBytes: number) {
    const r = this.photographs.get(id);
    if (!r || r.status !== "Uploading") return false;
    Object.assign(r, { status: "Rejected", rejectedReason: reason, sizeBytes });
    return true;
  }
  async markAvailableAndEnqueue(id: string, sizeBytes: number) {
    const r = this.photographs.get(id);
    if (this.jobs.some((j) => j.photographId === id && (j.status === "PENDING" || j.status === "PROCESSING"))) {
      throw new ConflictError(DUPLICATE_JOB_MESSAGE);
    }
    if (!r || r.status !== "Uploading") return false;
    Object.assign(r, { status: "Available", sizeBytes });
    this.jobs.push({ photographId: id, status: "PENDING" });
    return true;
  }
}
