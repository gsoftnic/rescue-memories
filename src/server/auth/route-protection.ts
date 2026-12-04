import { SESSION_COOKIE_NAME } from "./cookie";

/** Pages reachable without a session. Everything else is protected. */
const PUBLIC_PAGES = new Set(["/", "/sign-in", "/sign-up"]);
/** API routes reachable without a session. */
const PUBLIC_API = new Set(["/api/auth/sign-in", "/api/auth/sign-up", "/api/health"]);

export type ProtectionDecision =
  | { action: "next" }
  | { action: "unauthorized" }
  | { action: "redirect"; to: string };

/**
 * Optimistic gate on cookie presence only (edge-safe, no DB). Route handlers and pages
 * still validate the session through `getSession` before touching data.
 */
export function decideProtection(pathname: string, hasSessionCookie: boolean): ProtectionDecision {
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (PUBLIC_API.has(pathname) || hasSessionCookie) return { action: "next" };
    return { action: "unauthorized" };
  }
  if (PUBLIC_PAGES.has(pathname) || hasSessionCookie) return { action: "next" };
  const next = encodeURIComponent(pathname);
  return { action: "redirect", to: `/sign-in?next=${next}` };
}

export { SESSION_COOKIE_NAME };
