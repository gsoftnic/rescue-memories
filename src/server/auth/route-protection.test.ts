import { describe, expect, it } from "vitest";
import { decideProtection } from "./route-protection";

describe("decideProtection", () => {
  it("redirects protected pages to sign-in without a session", () => {
    expect(decideProtection("/altar", false)).toEqual({ action: "redirect", to: "/sign-in?next=%2Faltar" });
  });
  it("returns 401 for protected API routes without a session", () => {
    expect(decideProtection("/api/memorials", false)).toEqual({ action: "unauthorized" });
  });
  it("allows public pages and auth endpoints", () => {
    for (const p of ["/", "/sign-in", "/sign-up", "/api/auth/sign-in", "/api/auth/sign-up"]) {
      expect(decideProtection(p, false)).toEqual({ action: "next" });
    }
  });
  it("allows protected routes with a session cookie", () => {
    expect(decideProtection("/altar", true)).toEqual({ action: "next" });
    expect(decideProtection("/api/memorials", true)).toEqual({ action: "next" });
  });
});
