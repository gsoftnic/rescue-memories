import { describe, expect, it } from "vitest";
import { CANDLE_LABELS } from "./candle-text";

describe("candle labels (Req 11.7)", () => {
  it("uses the required text label for each state", () => {
    expect(CANDLE_LABELS).toEqual({
      Unlit: "Unlit",
      Pale_Flame: "Awaiting review",
      Golden_Flame: "Confirmed",
    });
  });
});
