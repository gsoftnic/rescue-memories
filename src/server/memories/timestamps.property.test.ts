import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService } from "./service";

const validText = fc
  .string({ minLength: 1, maxLength: 5000 })
  .filter((s) => s.trim().length > 0);

describe("memory timestamps property", () => {
  // Feature: rescue-memories-mvp, Property 8: updatedAt is never before createdAt and moves forward with edits
  // **Validates: Requirements 10.1**
  it("keeps updatedAt >= createdAt and never moves updatedAt backwards across edits", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom("family", "suggestion"),
        validText,
        validText,
        fc.integer({ min: 0, max: 3 }),
        async (flow, text, edited, extraAttempts) => {
          const repo = new InMemoryMemoryRepository();
          repo.addAltar({ id: "altarA", ownerId: "A" });
          repo.addMemorial({ id: "memA", altarId: "altarA" });
          repo.addSuggestion({ id: "s1", photographId: "p1", memorialId: "memA", text, aiModelId: "m", aiPromptVersion: "v1" });
          const svc = createMemoryService({ repo });

          const memory =
            flow === "family" ? await svc.addFamilyMemory("A", "memA", text) : await svc.editSuggestion("A", "s1", edited);

          let previous = (await repo.getMemory(memory.id))!;
          expect(previous.updatedAt.getTime()).toBeGreaterThanOrEqual(previous.createdAt.getTime());

          // First attempt is the valid edit (confirm); later attempts are rejected conflicts that must not regress updatedAt.
          for (let i = 0; i <= extraAttempts; i++) {
            try {
              if (flow === "family") await svc.confirmFamilyMemory("A", memory.id);
              else await svc.confirmEdited("A", memory.id);
            } catch {
              // conflict on repeat confirmation: state must be unchanged
            }
            const current = (await repo.getMemory(memory.id))!;
            expect(current.createdAt.getTime()).toBe(previous.createdAt.getTime());
            expect(current.updatedAt.getTime()).toBeGreaterThanOrEqual(current.createdAt.getTime());
            expect(current.updatedAt.getTime()).toBeGreaterThanOrEqual(previous.updatedAt.getTime());
            if (i === 0) expect(current.updatedAt.getTime()).toBeGreaterThan(previous.updatedAt.getTime());
            previous = current;
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
