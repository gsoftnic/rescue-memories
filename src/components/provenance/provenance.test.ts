import { describe, expect, it } from "vitest";
import {
  getPhotoAltText,
  getProvenanceLabel,
  isAiContent,
  isConfirmedContent,
  type Provenance,
} from "./provenance";

const ALL: Provenance[] = ["AI_GENERATED", "FAMILY_PROVIDED", "FAMILY_EDITED", "FAMILY_CONFIRMED"];

describe("getPhotoAltText", () => {
  it("prefers caption, then description, then empty", () => {
    expect(getPhotoAltText({ caption: "Abuela", description: "A woman" })).toBe("Abuela");
    expect(getPhotoAltText({ caption: " ", description: "A woman" })).toBe("A woman");
    expect(getPhotoAltText({ caption: null, description: null })).toBe("");
    expect(getPhotoAltText({})).toBe("");
  });
});

describe("getProvenanceLabel", () => {
  it("maps each provenance to its label", () => {
    expect(getProvenanceLabel("AI_GENERATED")).toBe("AI suggestion");
    expect(getProvenanceLabel("FAMILY_PROVIDED")).toBe("Family-provided");
    expect(getProvenanceLabel("FAMILY_EDITED")).toBe("Family-edited");
    expect(getProvenanceLabel("FAMILY_CONFIRMED")).toBe("Family-confirmed");
  });
});

describe("getPhotoAltText blank handling", () => {
  it("returns empty when caption and description are blank or whitespace", () => {
    expect(getPhotoAltText({ caption: "", description: "" })).toBe("");
    expect(getPhotoAltText({ caption: "  \n", description: "\t " })).toBe("");
    expect(getPhotoAltText({ description: undefined })).toBe("");
  });

  it("trims the chosen text and falls back when caption is empty", () => {
    expect(getPhotoAltText({ caption: "  Abuela  ", description: "A woman" })).toBe("Abuela");
    expect(getPhotoAltText({ caption: "", description: "  A woman " })).toBe("A woman");
  });
});

describe("provenance labels are distinct", () => {
  it("gives every provenance a unique, non-empty label", () => {
    const labels = ALL.map(getProvenanceLabel);
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(ALL.length);
  });
});

describe("isAiContent / isConfirmedContent", () => {
  it("flags only AI_GENERATED as AI content", () => {
    expect(ALL.filter(isAiContent)).toEqual(["AI_GENERATED"]);
  });

  it("flags only FAMILY_CONFIRMED as confirmed content", () => {
    expect(ALL.filter(isConfirmedContent)).toEqual(["FAMILY_CONFIRMED"]);
  });

  it("excludes unconfirmed AI content from a confirmed list", () => {
    const items = ALL.map((provenance, i) => ({ id: i, provenance }));
    const confirmed = items.filter((m) => isConfirmedContent(m.provenance));
    expect(confirmed.map((m) => m.provenance)).toEqual(["FAMILY_CONFIRMED"]);
    expect(confirmed.some((m) => isAiContent(m.provenance))).toBe(false);
  });
});
