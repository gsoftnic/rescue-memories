/** Pure security-header policy (edge-safe; used by src/proxy.ts). Req 13.7, 13.8. */

export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export interface HeaderContext {
  pathname: string;
  authenticated: boolean;
  production: boolean;
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

/** Headers to add to a response. HTML-only headers are skipped for API routes. */
export function securityHeadersFor(ctx: HeaderContext): Record<string, string> {
  const headers: Record<string, string> = {};
  if (ctx.authenticated) headers["X-Robots-Tag"] = "noindex";
  if (ctx.production && !isApiPath(ctx.pathname)) {
    headers["Content-Security-Policy"] = CSP;
    headers["X-Content-Type-Options"] = "nosniff";
    headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains";
  }
  return headers;
}
