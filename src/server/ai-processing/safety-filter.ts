import type { AiResult } from "./schema";

/**
 * Pure content filter (Req 15.2, 15.3, 15.9, 7.10).
 * Discards each item containing first-person speech, dialogue, or a named
 * person who is not legible in the photograph, and keeps the rest.
 */

// "I" is matched case-sensitively; the other pronouns in any case.
const FIRST_PERSON_I = /\b(?:I|I['’](?:m|ve|ll|d))\b/;
const FIRST_PERSON_OTHER =
  /\b(?:me|my|mine|myself|we|we['’](?:re|ve|ll|d)|our|ours|ourselves|us)\b/i;

const QUOTED = /["“”«»]([^"“”«»]{2,})["“”«»]/;
const SPEECH_VERB =
  /\b(?:said|says|say|saying|asked|asks|replied|replies|whispered|whispers|exclaimed|shouted|called out|told|tells|answered|murmured)\b/i;
const SPEAKER_LINE = /(?:^|\n)\s*[-–—]\s+\S|(?:^|\n)\s*[A-Z][\p{L}'’.-]{0,30}(?:\s[A-Z][\p{L}'’.-]{0,30})?\s*:\s+\S/u;

const NAME_WORD = "[A-Z][\\p{L}'’-]+";
const TITLED_NAME = new RegExp(
  `\\b(?:Mr|Mrs|Ms|Miss|Dr|Sir|Madam|Uncle|Aunt|Grandma|Grandpa|Grandmother|Grandfather)\\.?\\s+(${NAME_WORD}(?:\\s+${NAME_WORD})?)`,
  "gu",
);
const INTRODUCED_NAME = new RegExp(
  `\\b(?:named|called|known as|name is|name was)\\s+(${NAME_WORD}(?:\\s+${NAME_WORD})?)`,
  "gu",
);

export function containsFirstPerson(text: string): boolean {
  return FIRST_PERSON_I.test(text) || FIRST_PERSON_OTHER.test(text);
}

export function containsDialogue(text: string): boolean {
  if (SPEAKER_LINE.test(text)) return true;
  return QUOTED.test(text) && SPEECH_VERB.test(text);
}

/** Names introduced in the text that do not appear in the legible visible text. */
export function containsIllegibleName(text: string, visibleText: readonly string[]): boolean {
  const legible = visibleText.join("\n").toLowerCase();
  for (const re of [TITLED_NAME, INTRODUCED_NAME]) {
    for (const match of text.matchAll(re)) {
      const name = match[1].toLowerCase();
      const parts = name.split(/\s+/);
      const found = legible.includes(name) || parts.every((p) => legible.includes(p));
      if (!found) return true;
    }
  }
  return false;
}

export function isUnsafeItem(text: string, visibleText: readonly string[] = []): boolean {
  return (
    containsFirstPerson(text) ||
    containsDialogue(text) ||
    containsIllegibleName(text, visibleText)
  );
}

export interface FilteredAiResult {
  /** Null when the description itself was discarded. */
  description: string | null;
  suggestions: string[];
  questions: string[];
  discardedCount: number;
}

/**
 * Keeps clean items and drops tainted ones. The caller decides whether the
 * remaining counts still satisfy the schema minimums before storing.
 */
export function filterAiResult(result: AiResult): FilteredAiResult {
  const visible = result.visibleText;
  const keep = (s: string) => !isUnsafeItem(s, visible);

  const descriptionKept = keep(result.description);
  const suggestions = result.suggestions.filter(keep);
  const questions = result.questions.filter(keep);
  const discardedCount =
    (descriptionKept ? 0 : 1) +
    (result.suggestions.length - suggestions.length) +
    (result.questions.length - questions.length);

  return {
    description: descriptionKept ? result.description : null,
    suggestions,
    questions,
    discardedCount,
  };
}
