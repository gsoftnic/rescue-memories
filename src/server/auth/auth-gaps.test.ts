import { describe, expect, it } from "vitest";
import { DuplicateEmailError, InvalidCredentialsError, RateLimitedError } from "./errors";
import { SignInRateLimiter } from "./rate-limiter";
import { createAuthService, hashPassword, verifyPassword } from "./service";
import { InMemoryAuthStore } from "./store";

const PW = "correct horse battery";

describe("password hashing", () => {
  it("salts hashes, verifies the right password, and rejects a wrong one", async () => {
    const [h1, h2] = await Promise.all([hashPassword(PW), hashPassword(PW)]);
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain(PW);
    expect(await verifyPassword(PW, h1)).toBe(true);
    expect(await verifyPassword(PW + "!", h1)).toBe(false);
  });

  it("counts every character of a 128-char password (past bcrypt's 72-byte limit)", async () => {
    const a = "x".repeat(127) + "a";
    const b = "x".repeat(127) + "b";
    const h = await hashPassword(a);
    expect(await verifyPassword(a, h)).toBe(true);
    expect(await verifyPassword(b, h)).toBe(false);
  });
});

describe("auth edge cases", () => {
  const make = () => {
    const store = new InMemoryAuthStore();
    const auth = createAuthService({ store, limiter: new SignInRateLimiter(), bcryptCost: 4 });
    return { store, auth };
  };

  it("treats emails case-insensitively for duplicates and sign-in", async () => {
    const { auth } = make();
    await auth.signUp("User@Example.com", PW);
    await expect(auth.signUp("user@example.COM", PW)).rejects.toBeInstanceOf(DuplicateEmailError);
    await expect(auth.signIn("USER@example.com", PW, "1.1.1.1")).resolves.toBeDefined();
  });

  it("gives the invalid-credentials error for non-string or oversized input", async () => {
    const { auth } = make();
    await auth.signUp("a@b.c", PW);
    for (const [e, p] of [[null, PW], ["a@b.c", undefined], ["a@b.c", "x".repeat(2000)]] as const) {
      await expect(auth.signIn(e as never, p as never, "2.2.2.2")).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
  });

  it("counts successful sign-ins toward the rate limit", async () => {
    const { auth } = make();
    await auth.signUp("a@b.c", PW);
    for (let i = 0; i < 10; i++) await auth.signIn("a@b.c", PW, "3.3.3.3");
    await expect(auth.signIn("a@b.c", PW, "3.3.3.3")).rejects.toBeInstanceOf(RateLimitedError);
  });
});

describe("SignInRateLimiter", () => {
  it("allows exactly max attempts, reports retry time, and reset clears state", () => {
    let t = 0;
    const l = new SignInRateLimiter(3, 1000, () => t);
    for (let i = 0; i < 3; i++) l.consume("a");
    t = 400;
    expect(() => l.consume("a")).toThrow(RateLimitedError);
    expect(() => l.consume("b")).not.toThrow();
    t = 1000;
    expect(() => l.consume("a")).not.toThrow();
    l.reset();
    for (let i = 0; i < 3; i++) expect(() => l.consume("a")).not.toThrow();
  });
});
