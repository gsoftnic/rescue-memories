import fc from "fast-check";
import { describe, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService, MEMORY_TEXT_MAX } from "./service";

const validText = fc
  .string({ minLength: 1, maxLength: MEMORY_TEXT_MAX })
  .filter((t) => t.trim().length > 0);

type Kind = "edited" | "family";
type Op = { memory: number; action: "confirmEdited" | "confirmFamilyMemory" };

describe("memory version history", () => {
  // Feature: rescue-memories-mvp, Property 9: Version history is append-only
  // **Validates: Requirements 10.10**
  it("never removes or alters a previously recorded version across any sequence of operations", async () => {
    const scenario = fc.record({
      memories: fc.array(fc.tuple(fc.constantFrom<Kind>("edited", "family"), validText, validText), {
        minLength: 1,
        maxLength: 4,
      }),
      ops: fc.array(
        fc.record({
          memory: fc.nat(3),
          action: fc.constantFrom<Op["action"]>("confirmEdited", "confirmFamilyMemory"),
        }),
        { maxLength: 12 },
      ),
    });

    await fc.assert(
      fc.asyncProperty(scenario, async ({ memories, ops }) => {
        const repo = new InMemoryMemoryRepository();
        repo.addAltar({ id: "altar", ownerId: "owner" });
        repo.addMemorial({ id: "mem", altarId: "altar" });
        const svc = createMemoryService({ repo });

        const ids: string[] = [];
        for (const [i, [kind, original, edited]] of memories.entries()) {
          if (kind === "family") {
            ids.push((await svc.addFamilyMemory("owner", "mem", original)).id);
          } else {
            repo.addSuggestion({ id: `s${i}`, photographId: `p${i}`, memorialId: "mem", text: original });
            ids.push((await svc.editSuggestion("owner", `s${i}`, edited)).id);
          }
        }

        let previous = await Promise.all(ids.map((id) => svc.listVersions("owner", id)));
        for (const op of ops) {
          try {
            await svc[op.action]("owner", ids[op.memory % ids.length]);
          } catch {
            // Wrong-state confirmations are rejected; history must still be intact.
          }
          const current = await Promise.all(ids.map((id) => svc.listVersions("owner", id)));
          for (let i = 0; i < ids.length; i++) {
            for (const v of previous[i]) {
              if (!current[i].some((c) => JSON.stringify(c) === JSON.stringify(v))) return false;
            }
            if (current[i].length < previous[i].length) return false;
          }
          previous = current;
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });
});
