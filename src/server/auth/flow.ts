import {
  AuthValidationError,
  DuplicateEmailError,
  InvalidCredentialsError,
  RateLimitedError,
  type AuthField,
} from "./errors";
import { signIn, signUp, type Session } from "./service";

export type AuthFlowResult =
  | { ok: true; session: Session }
  | {
      ok: false;
      status: number;
      field?: AuthField;
      message: string;
      retryAfterSeconds?: number;
    };

async function run(fn: () => Promise<Session>): Promise<AuthFlowResult> {
  try {
    return { ok: true, session: await fn() };
  } catch (e) {
    if (e instanceof AuthValidationError) {
      return { ok: false, status: 400, field: e.field, message: e.message };
    }
    if (e instanceof DuplicateEmailError) {
      return { ok: false, status: 409, field: "email", message: e.message };
    }
    if (e instanceof InvalidCredentialsError) {
      return { ok: false, status: 401, message: e.message };
    }
    if (e instanceof RateLimitedError) {
      return {
        ok: false,
        status: 429,
        message: e.message,
        retryAfterSeconds: e.retryAfterSeconds,
      };
    }
    return { ok: false, status: 500, message: "Something went wrong. Please try again." };
  }
}

export const runSignUp = (email: unknown, password: unknown) =>
  run(() => signUp(email as string, password as string));

export const runSignIn = (email: unknown, password: unknown, clientAddress: string) =>
  run(() => signIn(email as string, password as string, clientAddress));

/** Client address from proxy headers; falls back to a shared bucket. */
export function clientAddressFrom(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
