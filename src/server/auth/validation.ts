import { AuthValidationError } from "./errors";

export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** One "@", non-empty local and domain parts, at most 254 characters. */
export function isValidEmail(email: string): boolean {
  if (email.length === 0 || email.length > EMAIL_MAX) return false;
  if (/\s/.test(email)) return false;
  const parts = email.split("@");
  return parts.length === 2 && parts[0].length > 0 && parts[1].length > 0;
}

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;
}

export function validateSignUpInput(email: unknown, password: unknown): { email: string; password: string } {
  if (typeof email !== "string" || !isValidEmail(normalizeEmail(email))) {
    throw new AuthValidationError("email", "Enter a valid email address (up to 254 characters).");
  }
  if (typeof password !== "string" || !isValidPassword(password)) {
    throw new AuthValidationError("password", `Password must be between ${PASSWORD_MIN} and ${PASSWORD_MAX} characters.`);
  }
  return { email: normalizeEmail(email), password };
}
