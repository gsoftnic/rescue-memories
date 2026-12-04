import { describe, expect, it } from "vitest";
import { securityHeadersFor } from "./headers";
import { SensitiveActionLimiter } from "./rate-limit";
import { RateLimitedError } from "@/server/shared/errors";

describe("securityHeadersFor", () => {
  it("adds all headers on production HTML for authenticated users", () => {
    const h = securityHeadersFor({ pathname: "/altar", authenticated: true, production: true });
    expect(h["X-Robots-Tag"]).toBe("noindex");
    expect(h["Content-Security-Policy"]).toBeTruthy();
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBeTruthy();
    expect(h["Strict-Transport-Security"]).toBeTruthy();
  });
  it("omits production headers in development and on API routes", () => {
    expect(securityHeadersFor({ pathname: "/altar", authenticated: false, production: false })).toEqual({});
    const api = securityHeadersFor({ pathname: "/api/x", authenticated: true, production: true });
    expect(Object.keys(api)).toEqual(["X-Robots-Tag"]);
  });
});

describe("SensitiveActionLimiter", () => {
  it("allows 30 then throws with retry time, per user, and recovers", () => {
    let t = 0;
    const l = new SensitiveActionLimiter(30, 60_000, () => t);
    for (let i = 0; i < 30; i++) l.consume("a");
    l.consume("b");
    t = 10_000;
    try {
      l.consume("a");
      throw new Error("expected throw");
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitedError);
      expect((e as RateLimitedError).retryAfterSeconds).toBe(50);
    }
    t = 60_000;
    expect(() => l.consume("a")).not.toThrow();
  });
});
