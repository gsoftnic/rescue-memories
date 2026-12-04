import fc from "fast-check";
import { describe, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService, MEMORY_TEXT_MAX } from "./service";

describe("rejecting then restoring a suggestion", () => {
  // Feature: rescue-memories-mvp, Property 6: Reject-then-restore round trip
  // **Validates: Requirements 9.6**
  it("returns the suggestion to Pending_Review with its text and other fields unchanged", async () => {
    const validText = fc
      .string({ minLength: 1, maxLength: MEMORY_TEXT_MAX })
      .filter((t) => t.trim().length > 0);

    await fc.assert(
      fc.asyncProperty(validText, async (text) => {
        const repo = new InMemoryMemoryRepository();
        repo.addAltar({ id: "altar", ownerId: "owner" });
        repo.addMemorial({ id: "mem", altarId: "altar" });
        repo.addSuggestion({ id: "s1", photographId: "p1", memorialId: "mem", text });
        const svc = createMemoryService({ repo });

        const before = await repo.getSuggestion("s1");
        await svc.rejectSuggestion("owner", "s1");
        const rejected = await repo.getSuggestion("s1");
        await svc.restoreSuggestion("owner", "s1");
        const after = await repo.getSuggestion("s1");

        return (
          before !== null &&
          rejected !== null &&
          rejected.reviewStatus === "REJECTED" &&
          rejected.text === text &&
          after !== null &&
          after.reviewStatus === "PENDING_REVIEW" &&
          JSON.stringify(after) === JSON.stringify(before)
        );
      }),
      { numRuns: 100 },
    );
  });
});
