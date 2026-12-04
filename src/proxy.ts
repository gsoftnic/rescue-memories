import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/cookie";
import { decideProtection } from "@/server/auth/route-protection";
import { securityHeadersFor } from "@/server/privacy/headers";

/** Next.js 16 "proxy" (formerly middleware): redirects protected pages, 401 for protected APIs. */
export function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const authenticated = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
  const decision = decideProtection(pathname, authenticated);
  let res: NextResponse;
  if (decision.action === "unauthorized") res = new NextResponse(null, { status: 401 });
  else if (decision.action === "redirect") res = NextResponse.redirect(new URL(decision.to, req.url));
  else res = NextResponse.next();
  const headers = securityHeadersFor({
    pathname,
    authenticated,
    production: process.env.NODE_ENV === "production",
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
