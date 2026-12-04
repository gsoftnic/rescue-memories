import { z } from "zod";
import { ValidationError } from "./errors";

/**
 * Trimmed text that must be non-blank and within [min, max] characters after trimming.
 * Messages are generated here so every field produces the same shape (Req 13.4).
 */
export function boundedText(label: string, max: number, min = 1) {
  const range =
    min <= 1 ? `${label} must be at most ${max} characters` : `${label} must be between ${min} and ${max} characters`;
  let schema = z
    .string({ error: `${label} must be text` })
    .trim()
    .min(1, { error: `${label} must not be blank` });
  if (min > 1) schema = schema.min(min, { error: range });
  return schema.max(max, { error: range });
}

/** Optional-aware variant: whitespace-only is rejected, not coerced to empty. */
export const nonBlank = (label: string) => z.string({ error: `${label} must be text` }).refine((v) => v.trim().length > 0, { error: `${label} must not be blank` });

export function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

/** Converts the first Zod issue into the uniform ValidationError. */
export function toValidationError(error: z.ZodError): ValidationError {
  const issue = error.issues[0];
  const field = issue && issue.path.length > 0 ? issue.path.map(String).join(".") : "input";
  return new ValidationError(field, issue?.message ?? "Invalid input");
}

/** Parses with a schema and throws ValidationError on failure. */
export function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw toValidationError(result.error);
  return result.data;
}
