import { describe, expect, it } from "vitest";
import { parseAiResult } from "./schema";
import { filterAiResult, isUnsafeItem } from "./safety-filter";
import { SYSTEM_PROMPT, buildAnalysisPrompt } from "./prompt";

const base = {
  description: "A faded print that appears to show two people outdoors.",
  visibleText: [],
  nothingDiscernible: false,
  suggestions: ["Possibly a family outing, given the picnic basket."],
  questions: ["Who is in this photograph?", "When was it taken?", "Where was it taken?"],
};

describe("parseAiResult", () => {
  it("accepts a valid result", () => {
    expect(parseAiResult(base)).not.toBeNull();
  });
  it("rejects fewer than 3 questions unless nothing is discernible", () => {
    const two = { ...base, questions: ["Who?", "When?"] };
    expect(parseAiResult(two)).toBeNull();
    expect(parseAiResult({ ...two, nothingDiscernible: true })).not.toBeNull();
  });
  it("rejects questions without a question mark and oversize items", () => {
    expect(parseAiResult({ ...base, questions: ["Who", "When?", "Where?"] })).toBeNull();
    expect(parseAiResult({ ...base, description: "x".repeat(1501) })).toBeNull();
    expect(parseAiResult({ ...base, suggestions: [] })).toBeNull();
    expect(parseAiResult({ ...base, suggestions: Array(6).fill("a") })).toBeNull();
  });
  it("rejects missing fields", () => {
    expect(parseAiResult({ description: "x" })).toBeNull();
  });
});

describe("filterAiResult", () => {
  it("drops tainted items and keeps the rest", () => {
    const result = parseAiResult({
      ...base,
      suggestions: ["I remember this day.", "Possibly a garden, given the flowers."],
      questions: ["Who is this?", "Was it said, \"come here\"?", "Where was it?"],
    })!;
    const out = filterAiResult(result);
    expect(out.suggestions).toEqual(["Possibly a garden, given the flowers."]);
    expect(out.questions).toEqual(["Who is this?", "Where was it?"]);
    expect(out.discardedCount).toBe(2);
  });
  it("discards illegible names but allows names in visible text", () => {
    expect(isUnsafeItem("A woman named Maria stands at left.")).toBe(true);
    expect(isUnsafeItem("A woman named Maria stands at left.", ["Maria"])).toBe(false);
    expect(isUnsafeItem("Two people stand near a tree.")).toBe(false);
  });
});

describe("prompt", () => {
  it("is versioned and carries no identifiers", () => {
    const p = buildAnalysisPrompt();
    expect(p.version).toBeTruthy();
    expect(SYSTEM_PROMPT).not.toMatch(/@|userId/i);
  });
});
