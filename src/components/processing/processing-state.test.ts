import { describe, expect, it } from "vitest";
import { getProcessingStateLabel, type ProcessingStateInput } from "./processing-state";

const base: ProcessingStateInput = {
  uploadStatus: "AVAILABLE",
  jobStatus: "COMPLETED",
  pendingReviewCount: 0,
  confirmedMemoryCount: 0,
};
const label = (o: Partial<ProcessingStateInput>) => getProcessingStateLabel({ ...base, ...o });

describe("getProcessingStateLabel", () => {
  it("maps each simple state", () => {
    expect(label({ uploadStatus: "UPLOADING", jobStatus: null })).toBe("Uploading");
    expect(label({ jobStatus: "PENDING" })).toBe("Waiting for recovery");
    expect(label({ jobStatus: "PROCESSING" })).toBe("Recovering memory");
    expect(label({})).toBe("Memory recovered");
  });

  it("rejected upload or failed job wins over everything", () => {
    expect(label({ uploadStatus: "REJECTED", jobStatus: null })).toBe("Failed");
    expect(label({ uploadStatus: "REJECTED", jobStatus: "COMPLETED", pendingReviewCount: 2 })).toBe("Failed");
    expect(label({ jobStatus: "FAILED", confirmedMemoryCount: 3 })).toBe("Failed");
    expect(label({ uploadStatus: "UPLOADING", jobStatus: "FAILED" })).toBe("Failed");
  });

  it("Uploading wins over job states", () => {
    expect(label({ uploadStatus: "UPLOADING", jobStatus: "PROCESSING" })).toBe("Uploading");
  });

  it("pending review wins over confirmed", () => {
    expect(label({ pendingReviewCount: 1, confirmedMemoryCount: 2 })).toBe("Awaiting family review");
  });

  it("Confirmed needs a confirmed memory and no pending items", () => {
    expect(label({ confirmedMemoryCount: 1 })).toBe("Confirmed");
  });

  it("never shows review or recovered labels before the job completes (Req 12.3)", () => {
    for (const jobStatus of [null, "PENDING", "PROCESSING", "FAILED"] as const) {
      const l = label({ jobStatus, pendingReviewCount: 2, confirmedMemoryCount: 2 });
      expect(["Memory recovered", "Awaiting family review", "Confirmed"]).not.toContain(l);
    }
  });
});
