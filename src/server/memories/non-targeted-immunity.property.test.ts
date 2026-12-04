import fc from "fast-check";
import { describe, it } from "vitest";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService, MEMORY_TEXT_MAX } from "./service";

const validText = fc.string({ minLength: 1, maxLength: 200 }).filter((t) => t.trim().length > 0);
const idx = fc.nat({ max: 4 });

type Op =
  | { kind: "confirm"; i: number }
  | { kind: "edit"; i: number; text: string }
  | { kind: "reject"; i: number }
  | { kind: "restore"; i: number }
  | { kind: "add"; text: string }
  | { kind: "confirmOther"; i: number }
  | { kind: "confirmEdited"; i: number }
  | { kind: "reanalyze"; text: string };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ kind: fc.constant("confirm" as const), i: idx }),
  fc.record({ kind: fc.constant("edit" as const), i: idx, text: validText }),
  fc.record({ kind: fc.constant("reject" as const), i: idx }),
  fc.record({ kind: fc.constant("restore" as const), i: idx }),
  fc.record({ kind: fc.constant("add" as const), text: validText }),
  fc.record({ kind: fc.constant("confirmOther" as const), i: idx }),
  fc.record({ kind: fc.constant("confirmEdited" as const), i: idx }),
  fc.record({ kind: fc.constant("reanalyze" as const), text: validText }),
);

describe("non-targeted Memory immunity", () => {
  // Feature: rescue-memories-mvp, Property 7: Non-targeted Memories are immune to unrelated operations
  // **Validates: Requirements 9.13, 9.15**
  it("never changes the text, provenance or review status of an untouched family Memory", async () => {
    await fc.assert(
      fc.asyncProperty(
        validText,
        fc.boolean(),
        fc.array(opArb, { maxLength: 30 }),
        async (targetText, confirmTarget, ops) => {
          const repo = new InMemoryMemoryRepository();
          repo.addAltar({ id: "altar", ownerId: "owner" });
          repo.addMemorial({ id: "mem", altarId: "altar" });
          for (let n = 0; n < 3; n++) {
            repo.addSuggestion({ id: `s${n}`, photographId: `p${n}`, memorialId: "mem", text: `ai ${n}` });
          }
          const svc = createMemoryService({ repo });

          let target = await svc.addFamilyMemory("owner", "mem", targetText);
          if (confirmTarget) target = await svc.confirmFamilyMemory("owner", target.id);
          const before = JSON.stringify(target);

          const suggestionIds = ["s0", "s1", "s2"];
          const otherMemoryIds: string[] = [];
          let extra = 0;
          const sid = (i: number) => suggestionIds[i % suggestionIds.length];
          const attempt = async (fn: () => Promise<unknown>) => {
            try {
              await fn();
            } catch {
              // Conflicts from invalid transitions are expected; they must not touch the target either.
            }
          };

          for (const op of ops) {
            switch (op.kind) {
              case "confirm":
                await attempt(async () => otherMemoryIds.push((await svc.confirmSuggestion("owner", sid(op.i))).id));
                break;
              case "edit":
                await attempt(async () => otherMemoryIds.push((await svc.editSuggestion("owner", sid(op.i), op.text)).id));
                break;
              case "reject":
                await attempt(() => svc.rejectSuggestion("owner", sid(op.i)));
                break;
              case "restore":
                await attempt(() => svc.restoreSuggestion("owner", sid(op.i)));
                break;
              case "add":
                await attempt(async () => otherMemoryIds.push((await svc.addFamilyMemory("owner", "mem", op.text)).id));
                break;
              case "confirmOther":
                if (otherMemoryIds.length > 0) {
                  await attempt(() => svc.confirmFamilyMemory("owner", otherMemoryIds[op.i % otherMemoryIds.length]));
                }
                break;
              case "confirmEdited":
                if (otherMemoryIds.length > 0) {
                  await attempt(() => svc.confirmEdited("owner", otherMemoryIds[op.i % otherMemoryIds.length]));
                }
                break;
              case "reanalyze": {
                const n = 3 + extra++;
                const id = `s${n}`;
                repo.addSuggestion({ id, photographId: `p${n}`, memorialId: "mem", text: op.text.slice(0, MEMORY_TEXT_MAX) });
                suggestionIds.push(id);
                break;
              }
            }
          }

          const after = await repo.getMemory(target.id);
          return after !== null && JSON.stringify(after) === before && (await repo.listVersions(target.id)).length === (confirmTarget ? 1 : 0);
        },
      ),
      { numRuns: 100 },
    );
  });
});
