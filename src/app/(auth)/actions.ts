"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signOut,
} from "@/server/auth";
import { clientAddressFrom, runSignIn, runSignUp, type AuthFlowResult } from "@/server/auth/flow";

export interface AuthFormState {
  email: string;
  errors: { email?: string; password?: string; form?: string };
}

function safeNext(value: FormDataEntryValue | null): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/altar";
}

async function finish(
  result: AuthFlowResult,
  email: string,
  next: string,
): Promise<AuthFormState> {
  if (!result.ok) {
    const message =
      result.status === 429 && result.retryAfterSeconds
        ? `${result.message} Try again in ${Math.ceil(result.retryAfterSeconds / 60)} minute(s).`
        : result.message;
    return {
      email,
      errors: result.field ? { [result.field]: message } : { form: message },
    };
  }
  (await cookies()).set(SESSION_COOKIE_NAME, result.session.id, sessionCookieOptions);
  redirect(next);
}

/** Only the email is preserved on error; the password is never echoed back. */
export async function signUpAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = String(form.get("email") ?? "");
  const result = await runSignUp(email, form.get("password"));
  return finish(result, email, "/altar");
}

export async function signInAction(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = String(form.get("email") ?? "");
  const address = clientAddressFrom(await headers());
  const result = await runSignIn(email, form.get("password"), address);
  return finish(result, email, safeNext(form.get("next")));
}

export async function signOutAction(): Promise<void> {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE_NAME)?.value;
  if (id) await signOut(id);
  jar.delete(SESSION_COOKIE_NAME);
  redirect("/sign-in");
}
