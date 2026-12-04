import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  calculateCandleState,
  calculateCandleStateFromCounts,
  type CandleCounts,
  type CandleCountsReader,
} from "./calculator";

describe("calculateCandleStateFromCounts", () => {
  // Feature: rescue-memories-mvp, Property 1: Candle state follows the precedence oracle
  // **Validates: Requirements 11.2, 11.3, 11.4**
  // Zero is weighted heavily so every branch (including Unlit) is exercised.
  const count = fc.oneof({ weight: 2, arbitrary: fc.constant(0) }, { weight: 3, arbitrary: fc.nat(50) });

  it("matches the precedence oracle", () => {
    fc.assert(
      fc.property(count, count, count, (pendingSuggestions, activeJobs, confirmedMemories) => {
        const expected =
          pendingSuggestions > 0 || activeJobs > 0 ? "Pale_Flame" : confirmedMemories > 0 ? "Golden_Flame" : "Unlit";
        expect(calculateCandleStateFromCounts({ pendingSuggestions, activeJobs, confirmedMemories })).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});

describe("calculateCandleState", () => {
  // Feature: rescue-memories-mvp, Property 2: Candle calculation is deterministic and read-only
  // **Validates: Requirements 11.1, 11.5, 11.8**
  it("is deterministic, order-independent, read-only, and agrees for niche and header", async () => {
    type Store = {
      suggestions: { memorialId: string; reviewStatus: string }[];
      jobs: { memorialId: string; status: string }[];
      memories: { memorialId: string; reviewStatus: string }[];
    };
    const memorialId = fc.constantFrom("m1", "m2", "m3");
    const storeArb: fc.Arbitrary<Store> = fc.record({
      suggestions: fc.array(
        fc.record({ memorialId, reviewStatus: fc.constantFrom("PENDING_REVIEW", "CONFIRMED", "REJECTED") }),
        { maxLength: 8 },
      ),
      jobs: fc.array(
        fc.record({ memorialId, status: fc.constantFrom("PENDING", "PROCESSING", "COMPLETED", "FAILED") }),
        { maxLength: 8 },
      ),
      memories: fc.array(
        fc.record({ memorialId, reviewStatus: fc.constantFrom("PENDING_REVIEW", "CONFIRMED", "REJECTED") }),
        { maxLength: 8 },
      ),
    });

    await fc.assert(
      fc.asyncProperty(
        storeArb,
        fc.array(memorialId, { minLength: 1, maxLength: 12 }),
        async (store, callOrder) => {
          const before = structuredClone(store);
          // Reader gets a frozen view: any write attempt would throw.
          const frozen = structuredClone(store);
          frozen.suggestions.forEach(Object.freeze);
          frozen.jobs.forEach(Object.freeze);
          frozen.memories.forEach(Object.freeze);
          Object.freeze(frozen.suggestions);
          Object.freeze(frozen.jobs);
          Object.freeze(frozen.memories);
          Object.freeze(frozen);

          const reader: CandleCountsReader = {
            async readCounts(id): Promise<CandleCounts> {
              return {
                pendingSuggestions: frozen.suggestions.filter(
                  (s) => s.memorialId === id && s.reviewStatus === "PENDING_REVIEW",
                ).length,
                activeJobs: frozen.jobs.filter(
                  (j) => j.memorialId === id && (j.status === "PENDING" || j.status === "PROCESSING"),
                ).length,
                confirmedMemories: frozen.memories.filter(
                  (m) => m.memorialId === id && m.reviewStatus === "CONFIRMED",
                ).length,
              };
            },
          };

          // Same result for every call on the same memorial, regardless of order or repetition.
          const seen = new Map<string, unknown>();
          for (const id of callOrder) {
            const result = await calculateCandleState(id, reader);
            if (seen.has(id)) expect(result).toEqual(seen.get(id));
            else seen.set(id, result);
          }
          // Niche and Memorial-page header computations agree (Req 11.8).
          for (const id of seen.keys()) {
            const niche = await calculateCandleState(id, reader);
            const header = await calculateCandleState(id, reader);
            expect(header).toEqual(niche);
            expect(niche).toEqual(seen.get(id));
          }
          // Stored data is unchanged.
          expect(frozen).toEqual(before);
          expect(Object.keys(reader)).toEqual(["readCounts"]);
        },
      ),
      { numRuns: 100 },
    );
  });

  // **Validates: Requirements 11.6**
  it("returns an error result, not Unlit, when reading fails", async () => {
    const reader: CandleCountsReader = {
      async readCounts() {
        throw new Error("db down");
      },
    };
    expect(await calculateCandleState("m1", reader)).toEqual({ ok: false, error: "candle_read_failed" });
  });
});
