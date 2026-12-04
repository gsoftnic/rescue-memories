import { RateLimitedError } from "./errors";

export const SIGN_IN_MAX_ATTEMPTS = 10;
export const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

/** In-memory sliding-window limiter keyed by client address. */
export class SignInRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max = SIGN_IN_MAX_ATTEMPTS,
    private readonly windowMs = SIGN_IN_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records an attempt; throws RateLimitedError when the window is already full. */
  consume(clientAddress: string): void {
    const t = this.now();
    const recent = (this.hits.get(clientAddress) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(clientAddress, recent);
      throw new RateLimitedError(Math.max(1, Math.ceil((recent[0] + this.windowMs - t) / 1000)));
    }
    recent.push(t);
    this.hits.set(clientAddress, recent);
  }

  reset(): void {
    this.hits.clear();
  }
}
