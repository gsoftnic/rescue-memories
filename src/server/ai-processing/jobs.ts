import { ConflictError, NotFoundError } from "../shared/errors";
import { requireOwnedRecord } from "../shared/ownership";
import type { AiProvenance, JobRecord, JobRepository } from "./job-repository";
import { filterAiResult } from "./safety-filter";
import { parseAiResult, type AiResult } from "./schema";

/**
 * Job Service: Processing_Job lifecycle and atomic AI result storage
 * (Req 6.2-6.9, 7.7, 9.15, 15.8, 15.10, 15.12).
 *
 * Callers outside this module (e.g. Media) only need `enqueueJob(photographId)`.
 * Ownership of the photograph must already have been checked by the caller.
 */

export const MAX_AUTO_RETRIES = 3;
export const RETRY_MIN_DELAY_MS = 5_000;
export const RETRY_MAX_DELAY_MS = 30_000;
export const ERROR_MESSAGE_MAX = 500;

export interface JobDeps {
  /** Defaults to the Prisma repository from `setJobRepository` or a lazily created client. */
  repo?: JobRepository;
  now?: () => Date;
}

let configuredRepo: JobRepository | null = null;

/** Wires the repository used when callers pass no `deps.repo` (production bootstrap, tests). */
export function setJobRepository(repo: JobRepository | null): void {
  configuredRepo = repo;
}

async function resolveRepo(deps: JobDeps): Promise<JobRepository> {
  if (deps.repo) return deps.repo;
  if (!configuredRepo) {
    const [{ PrismaClient }, { createPrismaJobRepository }] = await Promise.all([
      import("@prisma/client"),
      import("./job-repository-prisma"),
    ]);
    configuredRepo = createPrismaJobRepository(new PrismaClient());
  }
  return configuredRepo;
}

const clock = (deps: JobDeps): Date => (deps.now ?? (() => new Date()))();

export function capErrorMessage(message: string): string {
  return message.slice(0, ERROR_MESSAGE_MAX);
}

/** Backoff inside the 5-30 s window: 5 s, 10 s, 20 s, then capped at 30 s. */
export function retryDelayMs(retryCount: number): number {
  const delay = RETRY_MIN_DELAY_MS * 2 ** Math.max(0, retryCount);
  return Math.min(RETRY_MAX_DELAY_MS, Math.max(RETRY_MIN_DELAY_MS, delay));
}

/** Creates a Pending job. Rejects while another job for the photograph is Pending or Processing (Req 6.14). */
export async function enqueueJob(photographId: string, deps: JobDeps = {}): Promise<JobRecord> {
  const repo = await resolveRepo(deps);
  if (await repo.findActiveJobForPhotograph(photographId)) {
    throw new ConflictError("This photograph is already being processed.");
  }
  const job = await repo.insertJob(photographId);
  if (!job) throw new NotFoundError();
  return job;
}

/** Atomically takes the oldest due Pending job and marks it Processing. */
export async function claimNextPendingJob(deps: JobDeps = {}): Promise<JobRecord | null> {
  const repo = await resolveRepo(deps);
  return repo.claimNextPending(clock(deps));
}

/** Pending -> Processing. Already-Processing jobs are returned unchanged. */
export async function markProcessing(jobId: string, deps: JobDeps = {}): Promise<JobRecord> {
  const repo = await resolveRepo(deps);
  const moved = await repo.transitionJob(jobId, ["PENDING"], {
    status: "PROCESSING",
    startedAt: clock(deps),
    nextAttemptAt: null,
  });
  if (moved) return moved;
  const current = await repo.findJob(jobId);
  if (!current) throw new NotFoundError();
  if (current.status === "PROCESSING") return current;
  throw new ConflictError("This job can no longer be started.");
}

/**
 * Status-only transition Processing -> Completed. Stores no results; the normal
 * path is `completeJob`, which does this inside the same transaction as the results.
 */
export async function markCompleted(jobId: string, deps: JobDeps = {}): Promise<JobRecord> {
  const repo = await resolveRepo(deps);
  const done = await repo.transitionJob(jobId, ["PROCESSING"], {
    status: "COMPLETED",
    completedAt: clock(deps),
    errorMessage: null,
    nextAttemptAt: null,
  });
  if (done) return done;
  const current = await repo.findJob(jobId);
  if (!current) throw new NotFoundError();
  if (current.status === "COMPLETED") return current;
  throw new ConflictError("This job is not being processed.");
}

/** Marks the job Failed with a capped message. Stores nothing else. A Completed job is left as is. */
export async function markFailed(jobId: string, message: string, deps: JobDeps = {}): Promise<JobRecord> {
  const repo = await resolveRepo(deps);
  const failed = await repo.transitionJob(jobId, ["PENDING", "PROCESSING"], {
    status: "FAILED",
    errorMessage: capErrorMessage(message),
    completedAt: clock(deps),
    nextAttemptAt: null,
  });
  if (failed) return failed;
  const current = await repo.findJob(jobId);
  if (!current) throw new NotFoundError();
  return current;
}

/**
 * Returns a Processing job to Pending with a 5-30 s delay, for up to 3 automatic retries.
 * Returns null when the cap is reached (the caller then calls `markFailed`).
 */
export async function scheduleRetry(jobId: string, deps: JobDeps = {}): Promise<JobRecord | null> {
  const repo = await resolveRepo(deps);
  const job = await repo.findJob(jobId);
  if (!job) throw new NotFoundError();
  if (job.status !== "PROCESSING" || job.retryCount >= MAX_AUTO_RETRIES) return null;
  const now = clock(deps);
  return repo.transitionJob(jobId, ["PROCESSING"], {
    status: "PENDING",
    retryCount: job.retryCount + 1,
    nextAttemptAt: new Date(now.getTime() + retryDelayMs(job.retryCount)),
    startedAt: null,
  });
}

/** Schedules an automatic retry if any remain, otherwise marks the job Failed. */
export async function failOrScheduleRetry(jobId: string, message: string, deps: JobDeps = {}): Promise<JobRecord> {
  return (await scheduleRetry(jobId, deps)) ?? (await markFailed(jobId, message, deps));
}

/**
 * User-initiated retry. Always allowed for the owner, regardless of the automatic
 * retry count, and clears the previous error (Req 6.8).
 * - Failed or stuck Processing: the same job returns to Pending with a fresh retry count.
 * - Pending: returned unchanged.
 * - Completed: a new job is enqueued (reanalysis).
 */
export async function retryJob(userId: string, jobId: string, deps: JobDeps = {}): Promise<JobRecord> {
  const repo = await resolveRepo(deps);
  await requireOwnedRecord(repo, userId, "job", jobId);
  const job = await repo.findJob(jobId);
  if (!job) throw new NotFoundError();

  if (job.status === "PENDING") return job;
  if (job.status === "COMPLETED") return enqueueJob(job.photographId, { ...deps, repo });

  const active = await repo.findActiveJobForPhotograph(job.photographId);
  if (active && active.id !== job.id) {
    throw new ConflictError("This photograph is already being processed.");
  }
  const reset = await repo.transitionJob(jobId, ["FAILED", "PROCESSING"], {
    status: "PENDING",
    errorMessage: null,
    retryCount: 0,
    nextAttemptAt: null,
    startedAt: null,
    completedAt: null,
  });
  if (reset) return reset;
  // Status changed under us; report the current state.
  const current = await repo.findJob(jobId);
  if (!current) throw new NotFoundError();
  return current;
}

export const STUCK_PROCESSING_MS = 90_000;

/**
 * Startup sweep: returns jobs stuck in Processing for more than 90 seconds to Pending
 * so the poller picks them up again. Returns how many jobs were reset (Req 6.7).
 */
export async function resetStuckJobs(deps: JobDeps = {}): Promise<number> {
  const repo = await resolveRepo(deps);
  const now = clock(deps);
  const stale = await repo.listStaleProcessing(new Date(now.getTime() - STUCK_PROCESSING_MS));
  let reset = 0;
  for (const job of stale) {
    const moved = await repo.transitionJob(job.id, ["PROCESSING"], {
      status: "PENDING",
      startedAt: null,
      nextAttemptAt: null,
    });
    if (moved) reset++;
  }
  return reset;
}

export type CompleteJobOutcome =
  | { outcome: "stored" }
  | { outcome: "already_completed" }
  | { outcome: "failed"; reason: string };

function validProvenance(p: AiProvenance | undefined): p is AiProvenance {
  return (
    !!p &&
    typeof p.modelId === "string" &&
    p.modelId.trim().length > 0 &&
    typeof p.promptVersion === "string" &&
    p.promptVersion.trim().length > 0 &&
    p.generatedAtUtc instanceof Date &&
    !Number.isNaN(p.generatedAtUtc.getTime())
  );
}

/**
 * Stores the description, suggestions, and questions in one transaction as
 * AI_Generated / Pending_Review with model id, prompt version, and UTC timestamp.
 * Idempotent per job: a second call on a Completed job writes nothing.
 *
 * Nothing is stored, and the job is marked Failed, when the provenance is incomplete,
 * the result violates the schema, or the safety filter leaves fewer items than the
 * schema minimums (no partial store, Req 15.12, 7.4).
 */
export async function completeJob(
  jobId: string,
  result: AiResult,
  provenance: AiProvenance,
  deps: JobDeps = {},
): Promise<CompleteJobOutcome> {
  const repo = await resolveRepo(deps);
  const job = await repo.findJob(jobId);
  if (!job) throw new NotFoundError();
  if (job.status === "COMPLETED") return { outcome: "already_completed" };
  if (job.status !== "PROCESSING") throw new ConflictError("This job is not being processed.");

  const fail = async (reason: string): Promise<CompleteJobOutcome> => {
    await markFailed(jobId, reason, { ...deps, repo });
    return { outcome: "failed", reason };
  };

  if (!validProvenance(provenance)) return fail("AI provenance metadata was incomplete.");
  const parsed = parseAiResult(result);
  if (!parsed) return fail("The AI result did not match the expected format.");

  const filtered = filterAiResult(parsed);
  const minQuestions = parsed.nothingDiscernible ? 1 : 3;
  if (filtered.description === null || filtered.suggestions.length < 1 || filtered.questions.length < minQuestions) {
    return fail("The AI result did not meet the requirements after content filtering.");
  }

  try {
    const stored = await repo.storeResult({
      jobId,
      photographId: job.photographId,
      memorialId: job.memorialId,
      description: filtered.description,
      suggestions: filtered.suggestions,
      questions: filtered.questions,
      provenance,
      completedAt: clock(deps),
    });
    if (stored === "stored") return { outcome: "stored" };
    if (stored === "already_completed") return { outcome: "already_completed" };
    throw new ConflictError("This job is not being processed.");
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    // The transaction rolled back, so nothing was stored.
    return fail("The AI result could not be saved.");
  }
}
