import { RateLimitedError } from "@/server/shared/errors";

export const SENSITIVE_ACTION_MAX = 30;
export const SENSITIVE_ACTION_WINDOW_MS = 60_000;

/** Per-user sliding-window limiter (in-memory, single instance). Req 13.9. */
export class SensitiveActionLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max = SENSITIVE_ACTION_MAX,
    private readonly windowMs = SENSITIVE_ACTION_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records one request; throws RateLimitedError (with retry seconds) when the window is full. */
  consume(userId: string): void {
    const t = this.now();
    const recent = (this.hits.get(userId) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(userId, recent);
      throw new RateLimitedError(Math.max(1, Math.ceil((recent[0] + this.windowMs - t) / 1000)));
    }
    recent.push(t);
    this.hits.set(userId, recent);
  }

  reset(): void {
    this.hits.clear();
  }
}

const shared = new SensitiveActionLimiter();

/**
 * One shared quota (30 requests / 60 s per user) for upload initiation AND analysis retry.
 * Call at the top of each handler after the session is resolved; task 6.7's retry route must call it:
 *   consumeSensitiveActionQuota(session.userId);
 * Throws RateLimitedError, which toHttpResponse maps to 429 with retryAfterSeconds.
 */
export function consumeSensitiveActionQuota(userId: string): void {
  shared.consume(userId);
}

export function resetSensitiveActionQuota(): void {
  shared.reset();
}
