import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../shared/errors";
import { InMemoryJobRepository } from "./job-repository-memory";
import {
  claimNextPendingJob,
  completeJob,
  enqueueJob,
  markCompleted,
  markFailed,
  markProcessing,
  retryJob,
  scheduleRetry,
} from "./jobs";
import type { AiResult } from "./schema";

// Gap-filling cases for the Job service (task 6.9). Complements jobs.test.ts.
// Label precedence (getProcessingStateLabel, task 6.8) is not covered here.

const provenance = { modelId: "model-x", promptVersion: "archivist-v1", generatedAtUtc: new Date("2024-01-01T00:00:00Z") };

const goodResult: AiResult = {
  description: "A black and white photograph of a woman standing in a garden.",
  visibleText: [],
  nothingDiscernible: false,
  suggestions: ["The garden appears to have mattered to her."],
  questions: ["Who is in this photograph?", "Where was it taken?", "What was the occasion?"],
};

let repo: InMemoryJobRepository;
let t: Date;
const deps = () => ({ repo, now: () => t });

beforeEach(() => {
  repo = new InMemoryJobRepository();
  repo.addAltar({ id: "a1", ownerId: "u1" });
  repo.addMemorial({ id: "m1", altarId: "a1" });
  repo.addPhotograph("p1", "m1");
  t = new Date("2024-01-01T00:00:00Z");
});

describe("status transitions", () => {
  it("starts Pending with retry count 0 and no timestamps or error", async () => {
    const job = await enqueueJob("p1", deps());
    expect(job).toMatchObject({ status: "PENDING", retryCount: 0, errorMessage: null, completedAt: null });
  });

  it("Pending -> Processing -> Completed, setting completedAt", async () => {
    const job = await enqueueJob("p1", deps());
    const started = await markProcessing(job.id, deps());
    expect(started.status).toBe("PROCESSING");
    expect(started.startedAt).toEqual(t);
    t = new Date(t.getTime() + 1000);
    const done = await markCompleted(job.id, deps());
    expect(done).toMatchObject({ status: "COMPLETED", errorMessage: null });
    expect(done.completedAt).toEqual(t);
  });

  it("markProcessing is a no-op on a Processing job and conflicts on a Completed job", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    expect((await markProcessing(job.id, deps())).status).toBe("PROCESSING");
    await markCompleted(job.id, deps());
    await expect(markProcessing(job.id, deps())).rejects.toBeInstanceOf(ConflictError);
  });

  it("markCompleted conflicts on a Pending job", async () => {
    const job = await enqueueJob("p1", deps());
    await expect(markCompleted(job.id, deps())).rejects.toBeInstanceOf(ConflictError);
  });

  it("Processing -> Failed records a message and completedAt", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    const failed = await markFailed(job.id, "timed out", deps());
    expect(failed).toMatchObject({ status: "FAILED", errorMessage: "timed out" });
    expect(failed.completedAt).toEqual(t);
  });

  it("markFailed leaves a Completed job unchanged", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    await markCompleted(job.id, deps());
    const after = await markFailed(job.id, "late error", deps());
    expect(after).toMatchObject({ status: "COMPLETED", errorMessage: null });
  });
});

describe("failures store no partial results", () => {
  it("a schema-invalid result fails the job and stores nothing", async () => {
    const job = await enqueueJob("p1", deps());
    await claimNextPendingJob(deps());
    const bad = { ...goodResult, suggestions: [] } as AiResult;
    const out = await completeJob(job.id, bad, provenance, deps());
    expect(out.outcome).toBe("failed");
    expect(repo.suggestions).toHaveLength(0);
    expect(repo.questions).toHaveLength(0);
    expect(repo.descriptions.size).toBe(0);
    const stored = await repo.findJob(job.id);
    expect(stored?.status).toBe("FAILED");
    expect(stored?.errorMessage).toBeTruthy();
  });

  it("markFailed stores no results", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    await markFailed(job.id, "boom", deps());
    expect(repo.suggestions).toHaveLength(0);
    expect(repo.questions).toHaveLength(0);
    expect(repo.descriptions.size).toBe(0);
  });

  it("completeJob on a Failed job conflicts and stores nothing", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    await markFailed(job.id, "boom", deps());
    await expect(completeJob(job.id, goodResult, provenance, deps())).rejects.toBeInstanceOf(ConflictError);
    expect(repo.suggestions).toHaveLength(0);
  });
});

describe("retry count and cap", () => {
  it("increments retryCount by 1 per automatic retry and delays 5-30 s", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    for (let expected = 1; expected <= 3; expected++) {
      const retried = await scheduleRetry(job.id, deps());
      expect(retried?.retryCount).toBe(expected);
      const delay = retried!.nextAttemptAt!.getTime() - t.getTime();
      expect(delay).toBeGreaterThanOrEqual(5_000);
      expect(delay).toBeLessThanOrEqual(30_000);
      await markProcessing(job.id, deps());
    }
  });

  it("scheduleRetry returns null at the cap of 3 and when the job is not Processing", async () => {
    const job = await enqueueJob("p1", deps());
    expect(await scheduleRetry(job.id, deps())).toBeNull();
    await markProcessing(job.id, deps());
    for (let i = 0; i < 3; i++) {
      await scheduleRetry(job.id, deps());
      await markProcessing(job.id, deps());
    }
    expect(await scheduleRetry(job.id, deps())).toBeNull();
    expect((await repo.findJob(job.id))?.retryCount).toBe(3);
  });

  it("manual retry works after the cap and the job can be claimed again", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    for (let i = 0; i < 3; i++) {
      await scheduleRetry(job.id, deps());
      await markProcessing(job.id, deps());
    }
    await markFailed(job.id, "gave up", deps());
    const retried = await retryJob("u1", job.id, deps());
    expect(retried).toMatchObject({ id: job.id, status: "PENDING", errorMessage: null, completedAt: null });
    expect((await claimNextPendingJob(deps()))?.id).toBe(job.id);
  });

  it("manual retry of a Pending job leaves it unchanged", async () => {
    const job = await enqueueJob("p1", deps());
    expect(await retryJob("u1", job.id, deps())).toEqual(job);
  });

  it("manual retry of a Completed job enqueues a new job", async () => {
    const job = await enqueueJob("p1", deps());
    await markProcessing(job.id, deps());
    await markCompleted(job.id, deps());
    const next = await retryJob("u1", job.id, deps());
    expect(next.id).not.toBe(job.id);
    expect(next.status).toBe("PENDING");
  });
});

describe("duplicate active jobs", () => {
  it("rejects while Pending and while Processing, leaving the existing job unchanged", async () => {
    const job = await enqueueJob("p1", deps());
    await expect(enqueueJob("p1", deps())).rejects.toBeInstanceOf(ConflictError);
    expect(await repo.findJob(job.id)).toEqual(job);
    const started = await markProcessing(job.id, deps());
    await expect(enqueueJob("p1", deps())).rejects.toBeInstanceOf(ConflictError);
    expect(await repo.findJob(job.id)).toEqual(started);
    expect(await repo.findActiveJobForPhotograph("p1")).toMatchObject({ id: job.id });
  });

  it("allows a new job once the previous one is Failed or Completed", async () => {
    const first = await enqueueJob("p1", deps());
    await markProcessing(first.id, deps());
    await markFailed(first.id, "e", deps());
    const second = await enqueueJob("p1", deps());
    expect(second.id).not.toBe(first.id);
    await markProcessing(second.id, deps());
    await markCompleted(second.id, deps());
    expect((await enqueueJob("p1", deps())).status).toBe("PENDING");
  });
});
