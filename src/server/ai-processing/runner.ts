import { logger } from "../shared/logger";
import type { AiProvenance, JobRecord } from "./job-repository";
import type { AiResult } from "./schema";
import { claimNextPendingJob, completeJob, failOrScheduleRetry, resetStuckJobs } from "./jobs";
import { analyzePhotograph } from "./bedrock";

/**
 * Job Runner: in-process poller (Req 6.1, 6.3, 6.7, 6.8, 6.14).
 * Creating a job never waits for the AI; this poller claims Pending jobs every 2 s.
 * It also drives media-deletion retries every 60 s (Req 14.4).
 * Server-only: started from instrumentation.ts.
 */

export const POLL_INTERVAL_MS = 2_000;
export const DELETION_RETRY_INTERVAL_MS = 60_000;
const GENERIC_FAILURE = "The photograph could not be analyzed.";

export interface RunnerDeps {
  claim(): Promise<JobRecord | null>;
  analyze(photographId: string): Promise<{ result: AiResult; provenance: AiProvenance }>;
  complete(jobId: string, result: AiResult, provenance: AiProvenance): Promise<unknown>;
  failOrRetry(jobId: string, message: string): Promise<unknown>;
  runDeletionRetries(now: Date): Promise<unknown>;
  sweep(): Promise<number>;
  now(): Date;
}

export function defaultRunnerDeps(): RunnerDeps {
  return {
    claim: () => claimNextPendingJob(),
    analyze: (photographId) => analyzePhotograph(photographId),
    complete: (jobId, result, provenance) => completeJob(jobId, result, provenance),
    failOrRetry: (jobId, message) => failOrScheduleRetry(jobId, message),
    runDeletionRetries: async (now) => {
      const { runMediaDeletionRetries } = await import("../deletion/default");
      return runMediaDeletionRetries(now);
    },
    sweep: () => resetStuckJobs(),
    now: () => new Date(),
  };
}

export interface TickState {
  lastDeletionRetryAt: number | null;
}

/** Safe message for a failure: AnalysisFailedError messages are user-safe, anything else is generic. */
function failureMessage(error: unknown): string {
  return error instanceof Error && error.name === "AnalysisFailedError" ? error.message : GENERIC_FAILURE;
}

/**
 * One poller tick: process at most one Pending job, then run deletion retries if 60 s have passed.
 * Never throws; failures are recorded on the job or logged without content.
 */
export async function runnerTick(deps: RunnerDeps, state: TickState = { lastDeletionRetryAt: null }): Promise<void> {
  try {
    const job = await deps.claim();
    if (job) {
      try {
        const { result, provenance } = await deps.analyze(job.photographId);
        await deps.complete(job.id, result, provenance);
      } catch (error) {
        await deps.failOrRetry(job.id, failureMessage(error));
      }
    }
  } catch {
    logger.error("job runner tick failed");
  }

  const nowMs = deps.now().getTime();
  if (state.lastDeletionRetryAt === null || nowMs - state.lastDeletionRetryAt >= DELETION_RETRY_INTERVAL_MS) {
    state.lastDeletionRetryAt = nowMs;
    try {
      await deps.runDeletionRetries(deps.now());
    } catch {
      logger.error("media deletion retry failed");
    }
  }
}

export interface JobRunner {
  stop(): void;
}

/** Starts the sweep and the 2 s poller. Ticks never overlap. */
export function createJobRunner(deps: RunnerDeps = defaultRunnerDeps(), intervalMs = POLL_INTERVAL_MS): JobRunner {
  const state: TickState = { lastDeletionRetryAt: null };
  let running = false;

  deps.sweep().catch(() => logger.error("startup sweep failed"));

  const timer = setInterval(() => {
    if (running) return;
    running = true;
    runnerTick(deps, state).finally(() => {
      running = false;
    });
  }, intervalMs);
  timer.unref?.();

  return { stop: () => clearInterval(timer) };
}

const STARTED = Symbol.for("rescue-memories.jobRunner");

/** Starts the runner once per process. */
export function startJobRunner(): void {
  const g = globalThis as unknown as Record<symbol, JobRunner | undefined>;
  if (g[STARTED]) return;
  g[STARTED] = createJobRunner();
}
