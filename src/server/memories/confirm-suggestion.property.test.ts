import fc from "fast-check";
import { describe, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService, MEMORY_TEXT_MAX } from "./service";

describe("confirming a suggestion", () => {
  // Feature: rescue-memories-mvp, Property 3: Confirming a suggestion preserves its text
  // **Validates: Requirements 9.2**
  it("creates a Family_Confirmed memory with identical text and leaves the suggestion text unchanged", async () => {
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

        const memory = await svc.confirmSuggestion("owner", "s1");

        const stored = await repo.getSuggestion("s1");
        return (
          memory.text === text &&
          memory.provenance === "FAMILY_CONFIRMED" &&
          memory.reviewStatus === "CONFIRMED" &&
          stored !== null &&
          stored.text === text
        );
      }),
      { numRuns: 100 },
    );
  });
});
