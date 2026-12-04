export type AuthField = "email" | "password";

/** Field-level validation failure (HTTP 400). Same shape for every field. */
export class AuthValidationError extends Error {
  readonly status = 400;
  readonly errorType = "validation";
  constructor(
    readonly field: AuthField,
    message: string,
  ) {
    super(message);
    this.name = "AuthValidationError";
  }
}

export const INVALID_CREDENTIALS_MESSAGE = "The email or password is incorrect.";

/** Identical for unknown email and wrong password (HTTP 401). */
export class InvalidCredentialsError extends Error {
  readonly status = 401;
  readonly errorType = "invalid_credentials";
  constructor() {
    super(INVALID_CREDENTIALS_MESSAGE);
    this.name = "InvalidCredentialsError";
  }
}

/** Sign-up with an email that already has an account (HTTP 409). */
export class DuplicateEmailError extends Error {
  readonly status = 409;
  readonly errorType = "conflict";
  constructor() {
    super("An account with this email already exists. Please sign in.");
    this.name = "DuplicateEmailError";
  }
}

/** Too many sign-in attempts (HTTP 429). */
export class RateLimitedError extends Error {
  readonly status = 429;
  readonly errorType = "rate_limited";
  constructor(readonly retryAfterSeconds: number) {
    super("Too many sign-in attempts. Please try again later.");
    this.name = "RateLimitedError";
  }
}
