import type { PrismaClient } from "@prisma/client";

/**
 * Candle_State is derived on demand from stored data (Req 11.1, 11.5).
 * There is no stored candle column and no setter (Req 11.12).
 */
export type CandleState = "Unlit" | "Pale_Flame" | "Golden_Flame";

export interface CandleCounts {
  pendingSuggestions: number;
  activeJobs: number;
  confirmedMemories: number;
}

/** Read-only source of the three counts. */
export interface CandleCountsReader {
  readCounts(memorialId: string): Promise<CandleCounts>;
}

export type CandleResult = { ok: true; state: CandleState } | { ok: false; error: "candle_read_failed" };

/** Precedence: Pale_Flame, then Golden_Flame, then Unlit (Req 11.2-11.4). */
export function calculateCandleStateFromCounts(counts: CandleCounts): CandleState {
  if (counts.pendingSuggestions > 0 || counts.activeJobs > 0) return "Pale_Flame";
  if (counts.confirmedMemories > 0) return "Golden_Flame";
  return "Unlit";
}

/**
 * Read-only. On a read failure returns an error result (never Unlit) so the UI keeps
 * its previous state (Req 11.6).
 */
export async function calculateCandleState(
  memorialId: string,
  reader: CandleCountsReader,
): Promise<CandleResult> {
  try {
    const counts = await reader.readCounts(memorialId);
    return { ok: true, state: calculateCandleStateFromCounts(counts) };
  } catch {
    return { ok: false, error: "candle_read_failed" };
  }
}

export function createPrismaCandleCountsReader(db: PrismaClient): CandleCountsReader {
  return {
    async readCounts(memorialId) {
      const [pendingSuggestions, activeJobs, confirmedMemories] = await Promise.all([
        db.memorySuggestion.count({
          where: { reviewStatus: "PENDING_REVIEW", photograph: { memorialId } },
        }),
        db.processingJob.count({
          where: { status: { in: ["PENDING", "PROCESSING"] }, photograph: { memorialId } },
        }),
        db.memory.count({ where: { memorialId, reviewStatus: "CONFIRMED" } }),
      ]);
      return { pendingSuggestions, activeJobs, confirmedMemories };
    },
  };
}
