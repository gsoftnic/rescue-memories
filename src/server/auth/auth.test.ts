import { describe, expect, it } from "vitest";
import {
  AuthValidationError,
  DuplicateEmailError,
  InvalidCredentialsError,
  RateLimitedError,
} from "./errors";
import { SignInRateLimiter } from "./rate-limiter";
import { createAuthService } from "./service";
import { InMemoryAuthStore } from "./store";
import { buildSessionSetCookie, SESSION_COOKIE_NAME } from "./cookie";

const PW = "correct horse battery";

function setup() {
  let t = 1_000_000;
  const store = new InMemoryAuthStore();
  const limiter = new SignInRateLimiter(10, 15 * 60 * 1000, () => t);
  const auth = createAuthService({ store, limiter, now: () => t, bcryptCost: 4 });
  return { store, auth, advance: (ms: number) => (t += ms) };
}
const req = (id: string) => ({ headers: new Headers({ cookie: `${SESSION_COOKIE_NAME}=${id}` }) });

describe("auth service", () => {
  it("signs up, hashes the password, and resolves the session", async () => {
    const { store, auth } = setup();
    const s = await auth.signUp("A@Example.com", PW);
    const user = [...store.users.values()][0];
    expect(user.email).toBe("a@example.com");
    expect(user.passwordHash).not.toContain(PW);
    expect(await auth.getSession(req(s.id))).toEqual({ userId: user.id });
  });

  it("validates email and password with field names", async () => {
    const { auth } = setup();
    await expect(auth.signUp("no-at", PW)).rejects.toMatchObject({ field: "email" });
    await expect(auth.signUp("a@", PW)).rejects.toBeInstanceOf(AuthValidationError);
    await expect(auth.signUp("a@b.c", "x".repeat(11))).rejects.toMatchObject({ field: "password" });
    await expect(auth.signUp("a@b.c", "x".repeat(129))).rejects.toMatchObject({ field: "password" });
    await expect(auth.signUp("a@b.c", "x".repeat(128))).resolves.toBeDefined();
  });

  it("rejects duplicate email without changing the account", async () => {
    const { store, auth } = setup();
    await auth.signUp("a@b.c", PW);
    const before = [...store.users.values()][0].passwordHash;
    await expect(auth.signUp("a@b.c", "another password!")).rejects.toBeInstanceOf(DuplicateEmailError);
    expect(store.users.size).toBe(1);
    expect([...store.users.values()][0].passwordHash).toBe(before);
  });

  it("gives an identical error for unknown email and wrong password", async () => {
    const { auth } = setup();
    await auth.signUp("a@b.c", PW);
    const e1 = await auth.signIn("a@b.c", "wrong password!!", "1.1.1.1").catch((e) => e);
    const e2 = await auth.signIn("nobody@b.c", PW, "1.1.1.1").catch((e) => e);
    expect(e1).toBeInstanceOf(InvalidCredentialsError);
    expect(e2).toBeInstanceOf(InvalidCredentialsError);
    expect(e1.message).toBe(e2.message);
  });

  it("signs in and signs out; session is invalid afterwards", async () => {
    const { auth } = setup();
    await auth.signUp("a@b.c", PW);
    const s = await auth.signIn("a@b.c", PW, "1.1.1.1");
    expect(await auth.getSession(req(s.id))).not.toBeNull();
    await auth.signOut(s.id);
    expect(await auth.getSession(req(s.id))).toBeNull();
  });

  it("expires sessions after 7 days", async () => {
    const { auth, advance } = setup();
    const s = await auth.signUp("a@b.c", PW);
    advance(7 * 24 * 3600 * 1000 + 1);
    expect(await auth.getSession(req(s.id))).toBeNull();
  });

  it("rate limits the 11th attempt per address without evaluating credentials", async () => {
    const { auth, advance } = setup();
    await auth.signUp("a@b.c", PW);
    for (let i = 0; i < 10; i++) {
      await auth.signIn("a@b.c", "wrong password!!", "9.9.9.9").catch(() => {});
    }
    await expect(auth.signIn("a@b.c", PW, "9.9.9.9")).rejects.toBeInstanceOf(RateLimitedError);
    await expect(auth.signIn("a@b.c", PW, "8.8.8.8")).resolves.toBeDefined();
    advance(15 * 60 * 1000 + 1);
    await expect(auth.signIn("a@b.c", PW, "9.9.9.9")).resolves.toBeDefined();
  });

  it("ignores missing or unknown session cookies", async () => {
    const { auth } = setup();
    expect(await auth.getSession({ headers: new Headers() })).toBeNull();
    expect(await auth.getSession(req("nope"))).toBeNull();
  });

  it("builds an HttpOnly, Secure, SameSite=Lax 7-day cookie", () => {
    const c = buildSessionSetCookie("abc");
    expect(c).toContain("HttpOnly");
    expect(c).toContain("Secure");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain("Max-Age=604800");
  });
});
