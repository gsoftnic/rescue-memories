import type { OwnershipRepository } from "../shared/repositories/types";

/**
 * Persistence interface for Processing_Jobs and atomic AI result storage.
 * Implemented by Prisma (production) and in-memory (tests); see
 * job-repository-prisma.ts and job-repository-memory.ts.
 */

export type JobStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export interface JobRecord {
  id: string;
  photographId: string;
  memorialId: string;
  status: JobStatus;
  errorMessage: string | null;
  retryCount: number;
  nextAttemptAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  aiModelId: string | null;
  aiPromptVersion: string | null;
  aiGeneratedAtUtc: Date | null;
}

export interface AiProvenance {
  modelId: string;
  promptVersion: string;
  /** Generation time, UTC. */
  generatedAtUtc: Date;
}

/** Fields a status transition may change. Unlisted fields are left untouched. */
export interface JobPatch {
  status: JobStatus;
  errorMessage?: string | null;
  retryCount?: number;
  nextAttemptAt?: Date | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
}

export interface StoreResultInput {
  jobId: string;
  photographId: string;
  memorialId: string;
  description: string;
  suggestions: string[];
  questions: string[];
  provenance: AiProvenance;
  completedAt: Date;
}

/** "already_completed": the job was completed earlier; nothing was written. */
export type StoreResultOutcome = "stored" | "already_completed" | "not_processing";

export interface JobRepository extends OwnershipRepository {
  findJob(jobId: string): Promise<JobRecord | null>;
  /** The Pending or Processing job for a photograph, if any. */
  findActiveJobForPhotograph(photographId: string): Promise<JobRecord | null>;
  /** Creates a Pending job. Returns null if the photograph does not exist. */
  insertJob(photographId: string): Promise<JobRecord | null>;
  /**
   * Atomically moves the oldest due Pending job to Processing (sets startedAt).
   * Two concurrent callers never receive the same job.
   */
  claimNextPending(now: Date): Promise<JobRecord | null>;
  /** Processing jobs whose startedAt is before `before` (stuck jobs, Req 6.7 sweep). */
  listStaleProcessing(before: Date): Promise<JobRecord[]>;
  /**
   * Applies the patch only if the job's current status is in `from`.
   * Returns the updated job, or null if the job is missing or in another status.
   */
  transitionJob(jobId: string, from: readonly JobStatus[], patch: JobPatch): Promise<JobRecord | null>;
  /**
   * In ONE transaction: writes the description and its provenance onto the
   * Photograph, creates the MemorySuggestion (Pending_Review) and
   * ContextualQuestion (Open) rows, and marks the job Completed with provenance.
   * Either all of it is written or none of it. Idempotent per job.
   */
  storeResult(input: StoreResultInput): Promise<StoreResultOutcome>;
}
