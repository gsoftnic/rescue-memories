import { NextResponse } from "next/server";
import { buildSessionSetCookie } from "@/server/auth";
import { clientAddressFrom, runSignIn } from "@/server/auth/flow";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
  const r = await runSignIn(body.email, body.password, clientAddressFrom(req.headers));
  if (!r.ok) {
    return NextResponse.json(
      { errorType: r.status === 400 ? "validation" : "auth", field: r.field, message: r.message },
      {
        status: r.status,
        headers: r.retryAfterSeconds ? { "retry-after": String(r.retryAfterSeconds) } : undefined,
      },
    );
  }
  const res = NextResponse.json({ ok: true });
  res.headers.append("set-cookie", buildSessionSetCookie(r.session.id));
  return res;
}
