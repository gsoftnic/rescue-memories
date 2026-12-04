import { calculateCandleState, createPrismaCandleCountsReader } from "@/server/candle/calculator";
import { db } from "@/server/shared/db";
import { Candle } from "./Candle";
import type { CandleSize } from "./CandleGlyph";

/**
 * Server component used on every niche and in the Memorial header, so both always show
 * the same on-demand calculation. Callers have already ownership-checked the Memorial.
 */
export async function CandleSlot({ memorialId, size }: { memorialId: string; size?: CandleSize }) {
  const result = await calculateCandleState(memorialId, createPrismaCandleCountsReader(db));
  return <Candle memorialId={memorialId} state={result.ok ? result.state : null} size={size} />;
}
