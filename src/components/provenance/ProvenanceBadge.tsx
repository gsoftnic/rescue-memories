import { getProvenanceLabel, isAiContent, type Provenance } from "./provenance";

/** One always-visible text label per Memory. The AI label also carries a dashed border (non-color cue). */
export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const ai = isAiContent(provenance);
  return (
    <span
      data-provenance={provenance}
      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-sm font-semibold ${
        ai
          ? "border-dashed border-muted-silver text-muted-silver"
          : "border-solid border-current"
      }`}
    >
      {getProvenanceLabel(provenance)}
    </span>
  );
}
