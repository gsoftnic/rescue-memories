import { useId } from "react";
import type { CandleState } from "@/server/candle/calculator";

export type CandleSize = "sm" | "lg";

/** Drawing only. The state is always supplied by the caller, never chosen here. */
export function CandleGlyph({ state, size = "lg" }: { state: CandleState; size?: CandleSize }) {
  const uid = useId();
  const amber = `${uid}-amber`;
  const silver = `${uid}-silver`;
  return (
    <svg
      className={`candle shrink-0 ${size === "lg" ? "h-28 w-12" : "h-10 w-[17px]"}`}
      data-state={state}
      viewBox="0 0 48 112"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={amber}>
          <stop offset="0" stopColor="#e8b96e" stopOpacity="0.9" />
          <stop offset="1" stopColor="#e8b96e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={silver}>
          <stop offset="0" stopColor="#b5bdcc" stopOpacity="0.8" />
          <stop offset="1" stopColor="#b5bdcc" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="candle-halo-pale" cx="24" cy="22" r="22" fill={`url(#${silver})`} />
      <circle className="candle-halo-gold" cx="24" cy="22" r="24" fill={`url(#${amber})`} />
      <g className="candle-flame-group">
        <path className="candle-flame" d="M24 4 C32 16 34 26 24 36 C14 26 16 16 24 4 Z" />
        <path className="candle-core" d="M24 18 C28 23 28 29 24 33 C20 29 20 23 24 18 Z" fill="#f5f0e7" />
      </g>
      <line className="candle-wick" x1="24" y1="35" x2="24" y2="45" strokeWidth="1.6" strokeLinecap="round" />
      <rect className="candle-wax" x="12" y="44" width="24" height="60" rx="3" />
      <rect className="candle-wax-glow" x="12" y="44" width="24" height="60" rx="3" fill="#e8b96e" />
      <rect className="candle-base" x="6" y="102" width="36" height="5" rx="1.5" />
    </svg>
  );
}
