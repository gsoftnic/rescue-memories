import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "@/server/shared/errors";
import {
  NETWORK_MESSAGE,
  TIMEOUT_MESSAGE,
  TimeoutError,
  toClientFailure,
  toReviewError,
  withTimeout,
} from "./review-model";

describe("toReviewError", () => {
  it("passes through validation and conflict messages", () => {
    expect(toReviewError(new ValidationError("text", "Text must be between 1 and 5000 characters"))).toEqual({
      ok: false,
      message: "Text must be between 1 and 5000 characters",
    });
    expect(toReviewError(new ConflictError("This item is no longer awaiting review")).message).toBe(
      "This item is no longer awaiting review",
    );
  });

  it("hides internal details for unknown errors", () => {
    const r = toReviewError(new Error("ECONNREFUSED mysql://root@db:3306"));
    expect(r.ok).toBe(false);
    expect(r.message).not.toMatch(/mysql|ECONN/);
  });

  it("maps not-found to a respectful message", () => {
    expect(toReviewError(new NotFoundError()).message).toMatch(/could not find/i);
  });
});

describe("withTimeout", () => {
  it("resolves when the work finishes in time", async () => {
    await expect(withTimeout(Promise.resolve(1), 50)).resolves.toBe(1);
  });

  it("rejects with TimeoutError when the work is too slow", async () => {
    const slow = new Promise<number>((r) => setTimeout(() => r(1), 200));
    await expect(withTimeout(slow, 10)).rejects.toBeInstanceOf(TimeoutError);
  });

  it("propagates the work's own rejection", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 50)).rejects.toThrow("boom");
  });
});

describe("toClientFailure", () => {
  it("distinguishes timeouts from network failures", () => {
    expect(toClientFailure(new TimeoutError()).message).toBe(TIMEOUT_MESSAGE);
    expect(toClientFailure(new TypeError("fetch failed")).message).toBe(NETWORK_MESSAGE);
  });
});
