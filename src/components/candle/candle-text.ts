import type { CandleState } from "@/server/candle/calculator";

export const CANDLE_LABELS: Record<CandleState, string> = {
  Unlit: "Unlit",
  Pale_Flame: "Awaiting review",
  Golden_Flame: "Confirmed",
};

/** One plain sentence per state, shown with the large candle so the flame is never left to interpretation. */
export const CANDLE_MEANINGS: Record<CandleState, string> = {
  Unlit: "No memory recovered yet.",
  Pale_Flame: "Recovered memories are waiting for your family to review them.",
  Golden_Flame: "Your family has confirmed these memories.",
};