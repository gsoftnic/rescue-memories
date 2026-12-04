import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { AiResult } from "./schema";
import { filterAiResult } from "./safety-filter";

// Feature: rescue-memories-mvp, Property 16: The unsafe-content filter removes exactly the tainted items
// **Validates: Requirements 15.9**

interface Item {
  text: string;
  tainted: boolean;
}

const cleanBase = fc.constantFrom(
  "A faded photograph of a wooden porch with a rocking chair",
  "Two bicycles leaning against a brick wall",
  "A table set with plates and a vase of tulips",
  "A sandy beach with a striped umbrella",
  "A small dog sitting on a green lawn",
);

const taintFragment = fc.constantFrom(
  "I remember this place",
  "my favourite summer",
  "we were so happy there",
  "Our house by the lake",
  'She said "come inside before it rains"',
  "Mary: where are you going now",
  "- Hello there friend",
  "a man named Robert stands nearby",
  "Aunt Margaret holds the baby",
  "Mr. Johnson waves at the camera",
);

const clean: fc.Arbitrary<Item> = cleanBase.map((text) => ({ text, tainted: false }));
const tainted: fc.Arbitrary<Item> = fc
  .tuple(cleanBase, taintFragment)
  .map(([base, frag]) => {
    // Speaker-line dialogue is line-based by design, so it goes on its own line.
    const sep = /^(?:- |[A-Z][a-z]+: )/.test(frag) ? "\n" : ". ";
    return { text: `${base}${sep}${frag}.`, tainted: true };
  });
const item = fc.oneof(clean, tainted);

const asQuestion = (i: Item): Item => ({ ...i, text: i.text.replace(/[.?]+$/, "") + "?" });

describe("Property 16: unsafe-content filter removes exactly the tainted items", () => {
  it("keeps exactly the clean subset and counts the tainted ones", () => {
    fc.assert(
      fc.property(
        item,
        fc.array(item, { maxLength: 5 }),
        fc.array(item, { maxLength: 6 }),
        (description, suggestions, rawQuestions) => {
          const questions = rawQuestions.map(asQuestion);
          const input: AiResult = {
            description: description.text,
            visibleText: [],
            nothingDiscernible: false,
            suggestions: suggestions.map((s) => s.text),
            questions: questions.map((q) => q.text),
          };
          const out = filterAiResult(input);

          expect(out.description).toBe(description.tainted ? null : description.text);
          expect(out.suggestions).toEqual(suggestions.filter((s) => !s.tainted).map((s) => s.text));
          expect(out.questions).toEqual(questions.filter((q) => !q.tainted).map((q) => q.text));
          const taintedCount = [description, ...suggestions, ...questions].filter((i) => i.tainted).length;
          expect(out.discardedCount).toBe(taintedCount);
        },
      ),
      { numRuns: 200 },
    );
  });
});
