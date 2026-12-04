import { describe, expect, it } from "vitest";
import { calculateCandleStateFromCounts } from "@/server/candle/calculator";
import {
  DEMO_KEY_PREFIX,
  DEMO_USER_EMAIL,
  SeedConfigError,
  buildDemoPlan,
  candleCountsForPlan,
  resolveSeedConfig,
} from "./demo-data";

describe("buildDemoPlan", () => {
  it("covers every Candle_State with at least one Photograph (Req 17.7)", () => {
    const plan = buildDemoPlan();
    expect(new Set(plan.map((m) => m.expectedCandle))).toEqual(new Set(["Unlit", "Pale_Flame", "Golden_Flame"]));
    for (const m of plan) {
      expect(m.photographs.length).toBeGreaterThanOrEqual(1);
      expect(calculateCandleStateFromCounts(candleCountsForPlan(m))).toBe(m.expectedCandle);
      expect(m.deathDate.getTime()).toBeGreaterThanOrEqual(m.birthDate.getTime());
    }
  });

  it("uses demo-only storage keys and a reserved fake email", () => {
    for (const p of buildDemoPlan().flatMap((m) => m.photographs)) {
      expect(p.storageKey.startsWith(DEMO_KEY_PREFIX)).toBe(true);
    }
    expect(DEMO_USER_EMAIL.endsWith(".invalid")).toBe(true);
  });
});

describe("resolveSeedConfig", () => {
  it("is disabled unless SEED_DEMO_DATA is exactly 'true'", () => {
    expect(resolveSeedConfig({})).toEqual({ enabled: false });
    expect(resolveSeedConfig({ SEED_DEMO_DATA: "false", DEMO_USER_PASSWORD: "x".repeat(20) })).toEqual({
      enabled: false,
    });
  });

  it("requires a password of 12 to 128 characters when enabled", () => {
    expect(() => resolveSeedConfig({ SEED_DEMO_DATA: "true" })).toThrow(SeedConfigError);
    expect(() => resolveSeedConfig({ SEED_DEMO_DATA: "true", DEMO_USER_PASSWORD: "short" })).toThrow(SeedConfigError);
    expect(resolveSeedConfig({ SEED_DEMO_DATA: "true", DEMO_USER_PASSWORD: "a".repeat(12) })).toEqual({
      enabled: true,
      password: "a".repeat(12),
    });
  });
});
