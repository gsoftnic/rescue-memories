import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { InMemoryJobRepository } from "./job-repository-memory";
import { claimNextPendingJob, completeJob, enqueueJob } from "./jobs";

const provenance = { modelId: "model-x", promptVersion: "archivist-v1", generatedAtUtc: new Date("2024-01-01T00:00:00Z") };

// Plain words that the safety filter never discards (no pronouns, names, or quotes).
const word = fc.constantFrom("garden", "photograph", "porch", "window", "bicycle", "hat", "table", "lamp", "dress", "tree");
const sentence = (max: number) =>
  fc
    .array(word, { minLength: 1, maxLength: 8 })
    .map((w) => w.join(" ").slice(0, max - 1).trim() || "garden");

const validResult = fc.record({
  description: sentence(1500),
  visibleText: fc.array(sentence(200), { maxLength: 3 }),
  nothingDiscernible: fc.constant(false),
  suggestions: fc.array(sentence(300), { minLength: 1, maxLength: 5 }),
  questions: fc.array(sentence(199).map((s) => `${s}?`), { minLength: 3, maxLength: 6 }),
});

async function setup() {
  const repo = new InMemoryJobRepository();
  repo.addAltar({ id: "a1", ownerId: "u1" });
  repo.addMemorial({ id: "m1", altarId: "a1" });
  repo.addPhotograph("p1", "m1");
  const deps = { repo, now: () => new Date("2024-01-01T00:00:00Z") };
  const job = await enqueueJob("p1", deps);
  await claimNextPendingJob(deps);
  return { repo, deps, jobId: job.id };
}

const snapshot = (repo: InMemoryJobRepository) => ({
  descriptions: [...repo.descriptions.entries()].map(([k, v]) => [k, v.description, v.modelId, v.promptVersion]),
  suggestions: repo.suggestions.map((s) => [s.photographId, s.processingJobId, s.text, s.reviewStatus]),
  questions: repo.questions.map((q) => [q.memorialId, q.photographId, q.text, q.status]),
});

// Feature: rescue-memories-mvp, Property 14: Processing jobs are idempotent
// **Validates: Requirements 6.9**
describe("Property 14: Processing jobs are idempotent", () => {
  it("completing the same job N times leaves the same stored rows as completing it once", async () => {
    await fc.assert(
      fc.asyncProperty(validResult, fc.integer({ min: 2, max: 5 }), async (result, times) => {
        const once = await setup();
        expect(await completeJob(once.jobId, result, provenance, once.deps)).toEqual({ outcome: "stored" });
        const expected = snapshot(once.repo);

        const many = await setup();
        const outcomes = [];
        for (let i = 0; i < times; i++) outcomes.push(await completeJob(many.jobId, result, provenance, many.deps));

        expect(outcomes[0]).toEqual({ outcome: "stored" });
        for (const o of outcomes.slice(1)) expect(o).toEqual({ outcome: "already_completed" });
        expect(snapshot(many.repo)).toEqual(expected);
        expect(many.repo.suggestions).toHaveLength(result.suggestions.length);
        expect(many.repo.questions).toHaveLength(result.questions.length);
        expect(many.repo.descriptions.size).toBe(1);
        expect(many.repo.descriptions.get("p1")?.description).toBe(result.description);
      }),
      { numRuns: 100 },
    );
  });
});
