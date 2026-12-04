export type Provenance = "AI_GENERATED" | "FAMILY_PROVIDED" | "FAMILY_EDITED" | "FAMILY_CONFIRMED";

const LABELS: Record<Provenance, string> = {
  AI_GENERATED: "AI suggestion",
  FAMILY_PROVIDED: "Family-provided",
  FAMILY_EDITED: "Family-edited",
  FAMILY_CONFIRMED: "Family-confirmed",
};

/** The single visible text label for a provenance value. */
export function getProvenanceLabel(provenance: Provenance): string {
  return LABELS[provenance];
}

export function isAiContent(provenance: Provenance): boolean {
  return provenance === "AI_GENERATED";
}

export function isConfirmedContent(provenance: Provenance): boolean {
  return provenance === "FAMILY_CONFIRMED";
}

/** Alt text for a Photograph: caption, then description, then empty (decorative). */
export function getPhotoAltText(photo: {
  caption?: string | null;
  description?: string | null;
}): string {
  const caption = photo.caption?.trim();
  if (caption) return caption;
  const description = photo.description?.trim();
  if (description) return description;
  return "";
}
