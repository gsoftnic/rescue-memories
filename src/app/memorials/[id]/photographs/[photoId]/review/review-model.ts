import { ConflictError, NotFoundError, UnauthenticatedError, ValidationError } from "@/server/shared/errors";

/** A review request that takes longer than this is treated as failed (Req 9.12). */
export const REVIEW_TIMEOUT_MS = 10_000;

/** How long a success message stays visible (Req 12.8 asks for at least 5 seconds). */
export const SUCCESS_VISIBLE_MS = 6_000;

export const TIMEOUT_MESSAGE =
  "That is taking longer than expected, so we stopped waiting. Nothing was changed on your screen. Please try again.";

export const NETWORK_MESSAGE =
  "We could not reach the server. What you typed is still here. Please check your connection and try again.";

export type ReviewResult = { ok: true; message: string } | { ok: false; message: string };

/** Maps a thrown service error to a respectful message that never exposes internals (Req 12.9). */
export function toReviewError(e: unknown): ReviewResult {
  if (e instanceof ValidationError || e instanceof ConflictError) return { ok: false, message: e.userMessage };
  if (e instanceof UnauthenticatedError) return { ok: false, message: "Please sign in again to continue." };
  if (e instanceof NotFoundError) {
    return { ok: false, message: "We could not find that item. It may have been removed. Please refresh the page." };
  }
  return { ok: false, message: "That did not complete, and nothing was changed. Please try again." };
}

/**
 * Rejects with a TimeoutError if `work` has not settled after `ms`. The caller keeps its
 * previously displayed state because state only changes from a successful result.
 */
export function withTimeout<T>(work: Promise<T>, ms: number = REVIEW_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError()), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class TimeoutError extends Error {
  constructor() {
    super("timeout");
    this.name = "TimeoutError";
  }
}

/** Failure result for a request that timed out or never reached the server. */
export function toClientFailure(e: unknown): ReviewResult {
  return { ok: false, message: e instanceof TimeoutError ? TIMEOUT_MESSAGE : NETWORK_MESSAGE };
}
