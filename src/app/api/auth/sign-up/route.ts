import { NextResponse } from "next/server";
import { buildSessionSetCookie } from "@/server/auth";
import { runSignUp } from "@/server/auth/flow";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: unknown; password?: unknown };
  const r = await runSignUp(body.email, body.password);
  if (!r.ok) {
    return NextResponse.json(
      { errorType: r.status === 400 ? "validation" : "conflict", field: r.field, message: r.message },
      { status: r.status },
    );
  }
  const res = NextResponse.json({ ok: true }, { status: 201 });
  res.headers.append("set-cookie", buildSessionSetCookie(r.session.id));
  return res;
}
