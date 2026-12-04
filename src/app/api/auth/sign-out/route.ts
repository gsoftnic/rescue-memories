import { NextResponse } from "next/server";
import { buildClearSessionSetCookie, readSessionIdFromCookieHeader, signOut } from "@/server/auth";

export async function POST(req: Request) {
  const id = readSessionIdFromCookieHeader(req.headers.get("cookie"));
  if (id) await signOut(id);
  const res = new NextResponse(null, { status: 204 });
  res.headers.append("set-cookie", buildClearSessionSetCookie());
  return res;
}
