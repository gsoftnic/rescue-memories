import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { InMemoryJobRepository } from "./job-repository-memory";
import { claimNextPendingJob, completeJob, enqueueJob } from "./jobs";
import { parseAiResult } from "./schema";

const provenance = { modelId: "model-x", promptVersion: "archivist-v1", generatedAtUtc: new Date("2024-01-01T00:00:00Z") };

// Plain words that the safety filter never discards (no pronouns, names, or quotes).
const word = fc.constantFrom("garden", "photograph", "porch", "window", "bicycle", "hat", "table", "lamp", "dress", "tree");
const sentence = (max: number) =>
  fc
    .array(word, { minLength: 1, maxLength: 8 })
    .map((w) => w.join(" ").slice(0, max - 1).trim() || "garden");
const paddedTo = (len: number, suffix = "") => fc.constant("garden ".repeat(Math.ceil(len / 7)).slice(0, len - suffix.length) + suffix);
const question = sentence(199).map((s) => `${s}?`);

const validCandidate = fc
  .boolean()
  .chain((nothing) =>
    fc.record({
      description: sentence(1500),
      visibleText: fc.array(sentence(200), { maxLength: 3 }),
      nothingDiscernible: fc.constant(nothing),
      suggestions: fc.array(sentence(300), { minLength: 1, maxLength: 5 }),
      questions: fc.array(question, { minLength: nothing ? 1 : 3, maxLength: nothing ? 3 : 6 }),
    }),
  );

type Candidate = Record<string, unknown>;

// Each mutation takes a valid candidate and breaks exactly one schema rule.
const violation: fc.Arbitrary<Candidate> = validCandidate.chain((v) =>
  fc.oneof(
    fc.constantFrom("description", "visibleText", "nothingDiscernible", "suggestions", "questions").map((k) => {
      const rest = { ...(v as Candidate) };
      delete rest[k];
      return rest;
    }),
    fc.oneof(fc.constant(42), fc.constant(null), fc.constant(["x"])).map((d) => ({ ...v, description: d })),
    fc.oneof(fc.constant("yes"), fc.constant(0), fc.constant(null)).map((b) => ({ ...v, nothingDiscernible: b })),
    fc.oneof(fc.constant("text"), fc.constant([1, 2]), fc.constant(null)).map((s) => ({ ...v, suggestions: s })),
    fc.constant({ ...v, suggestions: [] }),
    fc.constant({ ...v, suggestions: Array(6).fill("garden") }),
    fc.constant({ ...v, questions: [] }),
    fc.constant({ ...v, questions: Array(7).fill("garden?") }),
    fc.constant({ ...v, nothingDiscernible: false, questions: ["garden?", "porch?"] }),
    fc.constant({ ...v, nothingDiscernible: true, questions: Array(4).fill("garden?") }),
    fc.constant({ ...v, questions: ["garden"] }),
    fc.constant({ ...v, description: "   " }),
    paddedTo(1501).map((d) => ({ ...v, description: d })),
    paddedTo(301).map((s) => ({ ...v, suggestions: [s] })),
    paddedTo(201, "?").map((q) => ({ ...v, nothingDiscernible: true, questions: [q] })),
    fc.constant({ ...v, visibleText: Array(11).fill("garden") }),
  ),
);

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

// Feature: rescue-memories-mvp, Property 15: AI result storage is all-or-nothing under schema validation
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2**
describe("Property 15: AI result storage is all-or-nothing under schema validation", () => {
  it("stores a complete conforming result for every valid candidate", async () => {
    await fc.assert(
      fc.asyncProperty(validCandidate, async (candidate) => {
        expect(parseAiResult(candidate)).not.toBeNull();
        const { repo, deps, jobId } = await setup();
        const out = await completeJob(jobId, candidate as never, provenance, deps);
        expect(out).toEqual({ outcome: "stored" });
        expect(repo.descriptions.get("p1")?.description).toBe(candidate.description);
        expect(repo.suggestions.map((s) => s.text)).toEqual(candidate.suggestions);
        expect(repo.questions.map((q) => q.text)).toEqual(candidate.questions);
        expect(repo.suggestions.every((s) => s.reviewStatus === "PENDING_REVIEW")).toBe(true);
        expect((await repo.findJob(jobId))?.status).toBe("COMPLETED");
      }),
      { numRuns: 100 },
    );
  });

  it("stores nothing for every schema-violating candidate", async () => {
    await fc.assert(
      fc.asyncProperty(violation, async (candidate) => {
        expect(parseAiResult(candidate)).toBeNull();
        const { repo, deps, jobId } = await setup();
        const out = await completeJob(jobId, candidate as never, provenance, deps);
        expect(out.outcome).toBe("failed");
        expect(repo.descriptions.size).toBe(0);
        expect(repo.suggestions).toHaveLength(0);
        expect(repo.questions).toHaveLength(0);
        expect((await repo.findJob(jobId))?.status).toBe("FAILED");
      }),
      { numRuns: 100 },
    );
  });

  it("is all-or-nothing for arbitrary mixed input", async () => {
    await fc.assert(
      fc.asyncProperty(fc.oneof(validCandidate, violation, fc.anything()), async (candidate) => {
        const { repo, deps, jobId } = await setup();
        const out = await completeJob(jobId, candidate as never, provenance, deps);
        const stored = repo.descriptions.size > 0;
        if (out.outcome === "stored") {
          expect(parseAiResult(candidate)).not.toBeNull();
          expect(stored && repo.suggestions.length > 0 && repo.questions.length > 0).toBe(true);
        } else {
          expect(stored || repo.suggestions.length > 0 || repo.questions.length > 0).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });
});
