import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError } from "../shared/errors";
import { InMemoryJobRepository } from "./job-repository-memory";
import {
  claimNextPendingJob,
  completeJob,
  enqueueJob,
  failOrScheduleRetry,
  markFailed,
  retryDelayMs,
  retryJob,
  scheduleRetry,
} from "./jobs";
import type { AiResult } from "./schema";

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

async function processing() {
  const job = await enqueueJob("p1", deps());
  const claimed = await claimNextPendingJob(deps());
  expect(claimed?.id).toBe(job.id);
  return job.id;
}

describe("enqueue and claim", () => {
  it("rejects a second active job and unknown photographs", async () => {
    await enqueueJob("p1", deps());
    await expect(enqueueJob("p1", deps())).rejects.toBeInstanceOf(ConflictError);
    await expect(enqueueJob("nope", deps())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("claims each pending job once and honours nextAttemptAt", async () => {
    const id = await processing();
    expect(await claimNextPendingJob(deps())).toBeNull();
    const retried = await scheduleRetry(id, deps());
    expect(retried?.status).toBe("PENDING");
    expect(await claimNextPendingJob(deps())).toBeNull();
    t = new Date(t.getTime() + 31_000);
    expect((await claimNextPendingJob(deps()))?.id).toBe(id);
  });
});

describe("retries", () => {
  it("keeps delays within 5-30 s", () => {
    for (let n = 0; n < 6; n++) {
      expect(retryDelayMs(n)).toBeGreaterThanOrEqual(5_000);
      expect(retryDelayMs(n)).toBeLessThanOrEqual(30_000);
    }
  });

  it("allows 3 automatic retries, then fails; manual retry still works and clears the error", async () => {
    const id = await processing();
    for (let i = 0; i < 3; i++) {
      expect((await failOrScheduleRetry(id, "boom", deps())).status).toBe("PENDING");
      t = new Date(t.getTime() + 31_000);
      await claimNextPendingJob(deps());
    }
    const failed = await failOrScheduleRetry(id, "x".repeat(900), deps());
    expect(failed.status).toBe("FAILED");
    expect(failed.errorMessage).toHaveLength(500);

    const again = await retryJob("u1", id, deps());
    expect(again.status).toBe("PENDING");
    expect(again.errorMessage).toBeNull();
  });

  it("refuses retry for a non-owner with NotFound", async () => {
    const id = await processing();
    await markFailed(id, "e", deps());
    await expect(retryJob("u2", id, deps())).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("completeJob", () => {
  it("stores everything with provenance and is idempotent", async () => {
    const id = await processing();
    expect(await completeJob(id, goodResult, provenance, deps())).toEqual({ outcome: "stored" });
    expect(await completeJob(id, goodResult, provenance, deps())).toEqual({ outcome: "already_completed" });
    expect(repo.suggestions).toHaveLength(1);
    expect(repo.suggestions[0].reviewStatus).toBe("PENDING_REVIEW");
    expect(repo.questions).toHaveLength(3);
    expect(repo.questions[0].memorialId).toBe("m1");
    expect(repo.descriptions.get("p1")?.modelId).toBe("model-x");
    const job = await repo.findJob(id);
    expect(job).toMatchObject({ status: "COMPLETED", aiModelId: "model-x", aiPromptVersion: "archivist-v1" });
    expect(job?.aiGeneratedAtUtc?.toISOString()).toBe("2024-01-01T00:00:00.000Z");
  });

  it("stores nothing when filtering leaves too few questions", async () => {
    const id = await processing();
    const tainted = { ...goodResult, questions: ["Who is in this photograph?", "Where was it taken?", 'Did she say "my dear"?'] };
    const out = await completeJob(id, tainted, provenance, deps());
    expect(out.outcome).toBe("failed");
    expect(repo.suggestions).toHaveLength(0);
    expect(repo.questions).toHaveLength(0);
    expect(repo.descriptions.size).toBe(0);
    expect((await repo.findJob(id))?.status).toBe("FAILED");
  });

  it("stores nothing when the transaction fails midway", async () => {
    const id = await processing();
    repo.beforeCommit = () => {
      throw new Error("db down");
    };
    expect((await completeJob(id, goodResult, provenance, deps())).outcome).toBe("failed");
    expect(repo.suggestions).toHaveLength(0);
    expect(repo.descriptions.size).toBe(0);
    expect((await repo.findJob(id))?.status).toBe("FAILED");
  });

  it("fails without storing when provenance is incomplete", async () => {
    const id = await processing();
    const out = await completeJob(id, goodResult, { ...provenance, modelId: "" }, deps());
    expect(out.outcome).toBe("failed");
    expect(repo.suggestions).toHaveLength(0);
  });
});
