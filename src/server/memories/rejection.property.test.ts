import fc from "fast-check";
import { describe, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService, MEMORY_TEXT_MAX } from "./service";

describe("rejecting a suggestion", () => {
  // Feature: rescue-memories-mvp, Property 5: Rejection preserves content and sets Rejected
  // **Validates: Requirements 9.5**
  it("sets Rejected and leaves text and every other field unchanged", async () => {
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
        const after = await repo.getSuggestion("s1");

        return (
          before !== null &&
          before.reviewStatus === "PENDING_REVIEW" &&
          after !== null &&
          after.reviewStatus === "REJECTED" &&
          after.text === text &&
          JSON.stringify({ ...after, reviewStatus: null }) === JSON.stringify({ ...before, reviewStatus: null })
        );
      }),
      { numRuns: 100 },
    );
  });
});
