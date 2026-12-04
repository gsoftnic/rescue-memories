import Link from "next/link";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { isAiContent, isConfirmedContent, type Provenance } from "./provenance";

export interface MemoryCardProps {
  title?: string | null;
  text: string;
  provenance: Provenance;
  /** Preserved AI text, present when the family edited an AI suggestion. */
  originalAiText?: string | null;
  /** Link to the source Photograph page; omit when there is none. */
  photographHref?: string | null;
  /** True when a source Photograph exists but its file can no longer be shown. */
  photoUnavailable?: boolean;
  /** True when the source Photograph was deleted and this Memory was kept (Req 14.8). */
  sourceRemoved?: boolean;
}

export function MemoryCard({
  title,
  text,
  provenance,
  originalAiText,
  photographHref,
  photoUnavailable = false,
  sourceRemoved = false,
}: MemoryCardProps) {
  const ai = isAiContent(provenance);
  const confirmed = isConfirmedContent(provenance);
  const showOriginal = Boolean(originalAiText) && originalAiText !== text;

  const surface = confirmed
    ? "surface-paper border border-solid border-candle-gold bg-memory-paper text-midnight-indigo"
    : ai
      ? "border-2 border-dashed border-muted-silver bg-muted-blue text-warm-ivory"
      : "border border-solid border-indigo-gray bg-deep-navy text-warm-ivory";

  return (
    <article className={`rounded-lg p-6 ${surface}`}>
      <div className="flex flex-wrap items-center gap-2">
        <ProvenanceBadge provenance={provenance} />
        {ai ? <span className="text-sm italic">AI-generated</span> : null}
      </div>

      {title ? (
        <h3 className={`mt-3 font-serif ${confirmed ? "text-2xl" : "text-xl"}`}>{title}</h3>
      ) : null}
      <p className={`mt-3 whitespace-pre-wrap ${confirmed ? "text-lg" : "text-base"}`}>{text}</p>

      {sourceRemoved ? (
        <p role="note" data-source-removed className="mt-4 rounded border border-dashed border-current px-3 py-2 text-sm">
          The source photograph was removed. This memory was kept.
        </p>
      ) : photoUnavailable ? (
        <p role="note" className="mt-4 rounded border border-dashed border-current px-3 py-2 text-sm">
          The source photograph is not available right now.
        </p>
      ) : photographHref ? (
        <p className="mt-4">
          <Link href={photographHref} className="underline underline-offset-4">
            View source photograph
          </Link>
        </p>
      ) : null}

      {showOriginal ? (
        <details className="mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">
            View original
          </summary>
          <div className="mt-2 space-y-3 text-sm">
            <div>
              <p className="font-semibold">Original AI-generated text</p>
              <p className="mt-1 whitespace-pre-wrap border border-dashed border-current p-3">
                {originalAiText}
              </p>
            </div>
            <div>
              <p className="font-semibold">Family-edited text</p>
              <p className="mt-1 whitespace-pre-wrap">{text}</p>
            </div>
          </div>
        </details>
      ) : null}
    </article>
  );
}
