import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService } from "./service";

const validText = fc
  .string({ minLength: 1, maxLength: 5000 })
  .filter((s) => s.trim().length > 0);

describe("edit suggestion property", () => {
  // Feature: rescue-memories-mvp, Property 4: Editing a suggestion preserves the original AI text
  // **Validates: Requirements 9.3**
  it("stores edited text as Family_Edited / Pending_Review and keeps the original AI text", async () => {
    await fc.assert(
      fc.asyncProperty(validText, validText, async (aiText, edited) => {
        const repo = new InMemoryMemoryRepository();
        repo.addAltar({ id: "altarA", ownerId: "A" });
        repo.addMemorial({ id: "memA", altarId: "altarA" });
        repo.addSuggestion({ id: "s1", photographId: "p1", memorialId: "memA", text: aiText, aiModelId: "m", aiPromptVersion: "v1" });
        const svc = createMemoryService({ repo });

        const memory = await svc.editSuggestion("A", "s1", edited);

        expect(memory.text).toBe(edited);
        expect(memory.provenance).toBe("FAMILY_EDITED");
        expect(memory.reviewStatus).toBe("PENDING_REVIEW");
        expect(memory.originalAiText).toBe(aiText);

        const stored = await repo.getMemory(memory.id);
        expect(stored).toMatchObject({ text: edited, provenance: "FAMILY_EDITED", reviewStatus: "PENDING_REVIEW", originalAiText: aiText });
        expect((await repo.getSuggestion("s1"))!.text).toBe(aiText);
      }),
      { numRuns: 100 },
    );
  });
});
