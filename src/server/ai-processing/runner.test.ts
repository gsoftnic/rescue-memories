import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnalysisFailedError } from "../shared/errors";
import { InMemoryJobRepository } from "./job-repository-memory";
import { claimNextPendingJob, completeJob, enqueueJob, failOrScheduleRetry, resetStuckJobs } from "./jobs";
import { runnerTick, type RunnerDeps, type TickState } from "./runner";

const result = {
  description: "A family seated on a porch.",
  visibleText: [],
  nothingDiscernible: false,
  suggestions: ["Perhaps a summer afternoon."],
  questions: ["Who is on the left?", "Where was this taken?", "What season was it?"],
};
const provenance = { modelId: "m", promptVersion: "v1", generatedAtUtc: new Date("2024-01-01T00:00:00Z") };

let repo: InMemoryJobRepository;
let t: Date;
let deletion: ReturnType<typeof vi.fn<(now: Date) => void>>;

function makeDeps(analyze: RunnerDeps["analyze"]): RunnerDeps {
  const d = { repo, now: () => t };
  return {
    claim: () => claimNextPendingJob(d),
    analyze,
    complete: (id, r, p) => completeJob(id, r as never, p, d),
    failOrRetry: (id, msg) => failOrScheduleRetry(id, msg, d),
    runDeletionRetries: async (now) => deletion(now),
    sweep: () => resetStuckJobs(d),
    now: () => t,
  };
}

beforeEach(() => {
  repo = new InMemoryJobRepository();
  repo.addAltar({ id: "a1", ownerId: "u1" });
  repo.addMemorial({ id: "m1", altarId: "a1" });
  repo.addPhotograph("p1", "m1");
  t = new Date("2024-01-01T00:00:00Z");
  deletion = vi.fn<(now: Date) => void>();
});

describe("runnerTick", () => {
  it("claims a pending job, analyzes it and completes it", async () => {
    const job = await enqueueJob("p1", { repo, now: () => t });
    await runnerTick(makeDeps(async () => ({ result, provenance })));
    expect((await repo.findJob(job.id))?.status).toBe("COMPLETED");
    expect(repo.suggestions).toHaveLength(1);
  });

  it("schedules a retry when analysis fails and stores nothing", async () => {
    const job = await enqueueJob("p1", { repo, now: () => t });
    await runnerTick(
      makeDeps(async () => {
        throw new AnalysisFailedError("Analysis failed.");
      }),
    );
    const after = await repo.findJob(job.id);
    expect(after?.status).toBe("PENDING");
    expect(after?.retryCount).toBe(1);
    expect(repo.suggestions).toHaveLength(0);
  });

  it("runs deletion retries at most once per 60 seconds", async () => {
    const deps = makeDeps(async () => ({ result, provenance }));
    const state: TickState = { lastDeletionRetryAt: null };
    await runnerTick(deps, state);
    t = new Date(t.getTime() + 2_000);
    await runnerTick(deps, state);
    expect(deletion).toHaveBeenCalledTimes(1);
    t = new Date(t.getTime() + 60_000);
    await runnerTick(deps, state);
    expect(deletion).toHaveBeenCalledTimes(2);
  });
});

describe("resetStuckJobs", () => {
  it("resets only jobs Processing for more than 90 seconds", async () => {
    const job = await enqueueJob("p1", { repo, now: () => t });
    await claimNextPendingJob({ repo, now: () => t });
    t = new Date(t.getTime() + 60_000);
    expect(await resetStuckJobs({ repo, now: () => t })).toBe(0);
    t = new Date(t.getTime() + 31_000);
    expect(await resetStuckJobs({ repo, now: () => t })).toBe(1);
    expect((await repo.findJob(job.id))?.status).toBe("PENDING");
  });
});
