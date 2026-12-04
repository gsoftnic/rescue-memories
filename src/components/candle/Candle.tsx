"use client";

import { useEffect, useState } from "react";
import type { CandleState } from "@/server/candle/calculator";
import { CANDLE_LABELS, CANDLE_MEANINGS } from "./candle-text";
import { CandleGlyph, type CandleSize } from "./CandleGlyph";

/**
 * Last successfully read state per Memorial. Module-level so it survives client
 * navigation between the altar and a Memorial page (Req 11.6). It is also the starting
 * point of the flame transition, so a confirmation made elsewhere is seen as a change.
 */
const lastKnown = new Map<string, CandleState>();

/** `state` is null when the server could not read the counts. */
export function Candle({
  memorialId,
  state,
  size = "sm",
}: {
  memorialId: string;
  state: CandleState | null;
  size?: CandleSize;
}) {
  const [shown, setShown] = useState<CandleState | null>(() => lastKnown.get(memorialId) ?? state);

  useEffect(() => {
    if (!state) return;
    lastKnown.set(memorialId, state);
    // Deferred one frame so the flame animates from the last known state to the new one.
    const frame = requestAnimationFrame(() => setShown(state));
    return () => cancelAnimationFrame(frame);
  }, [memorialId, state]);

  const large = size === "lg";

  return (
    <div className={`inline-flex flex-col items-center gap-1 ${large ? "text-center" : ""}`}>
      {shown ? (
        <span
          data-candle={memorialId}
          data-state={shown}
          className={`inline-flex items-center gap-2 ${large ? "flex-col" : ""}`}
        >
          <CandleGlyph state={shown} size={size} />
          <span className={large ? "text-base font-semibold" : ""}>{CANDLE_LABELS[shown]}</span>
          {large ? <span className="max-w-56 text-sm text-muted-silver">{CANDLE_MEANINGS[shown]}</span> : null}
        </span>
      ) : null}
      {state === null ? (
        <p role="alert" className="text-muted-silver">
          {shown
            ? "We couldn't refresh the candle just now. Showing its last known state."
            : "We couldn't read the candle just now. Please refresh the page to try again."}
        </p>
      ) : null}
    </div>
  );
}
