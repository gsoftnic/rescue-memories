import { z } from "zod";

/**
 * Typed schema for the model's JSON response (Req 7.1, 7.2, 7.3, 7.9, 8.1, 8.2).
 * Validation is all-or-nothing: callers store the parsed value or nothing.
 */

export const DESCRIPTION_MAX = 1500;
export const SUGGESTION_MAX = 300;
export const QUESTION_MAX = 200;
export const VISIBLE_TEXT_MAX = 200;

const nonBlank = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length >= 1, "must not be blank");

const questionText = nonBlank(QUESTION_MAX).refine(
  (s) => s.trimEnd().endsWith("?"),
  "must end with a question mark",
);

export const aiResultSchema = z
  .object({
    description: nonBlank(DESCRIPTION_MAX),
    /** Text legible in the photograph; also echoed in the description (Req 7.8). */
    visibleText: z.array(nonBlank(VISIBLE_TEXT_MAX)).max(10),
    /** True when little or nothing can be seen (Req 7.9). */
    nothingDiscernible: z.boolean(),
    suggestions: z.array(nonBlank(SUGGESTION_MAX)).min(1).max(5),
    questions: z.array(questionText).min(1).max(6),
  })
  .superRefine((value, ctx) => {
    const min = value.nothingDiscernible ? 1 : 3;
    const max = value.nothingDiscernible ? 3 : 6;
    if (value.questions.length < min || value.questions.length > max) {
      ctx.addIssue({
        code: "custom",
        path: ["questions"],
        message: `expected ${min} to ${max} questions`,
      });
    }
  });

export type AiResult = z.infer<typeof aiResultSchema>;

/** Returns the validated result, or null when the response violates the schema. */
export function parseAiResult(raw: unknown): AiResult | null {
  const parsed = aiResultSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
