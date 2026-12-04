import Link from "next/link";
import { DeleteControl } from "@/components/deletion/DeleteControl";
import { getPhotoAltText } from "@/components/provenance/provenance";
import { deletePhotographAction } from "../deletion/actions";
import type { PhotoItem } from "./data";
import { ProcessingStatus } from "./ProcessingStatus";

/** Photographs at their original aspect ratio (Req 16.13). Alt text per Req 16.5. */
export function PhotographGrid({
  photographs,
  memorialName,
  memorialId,
}: {
  photographs: PhotoItem[];
  memorialName: string;
  memorialId: string;
}) {
  if (photographs.length === 0) return null;
  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {photographs.map((p, i) => (
        <li
          key={p.id}
          data-photograph-id={p.id}
          className="artifact flex flex-col gap-4 rounded-lg border border-indigo-gray bg-muted-blue p-3"
        >
          {p.url ? (
            <div className="photo-print">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={getPhotoAltText({ description: p.description })} />
            </div>
          ) : (
            <div
              role="img"
              aria-label={`Photograph ${i + 1} of ${memorialName} is unavailable right now`}
              className="flex min-h-40 items-center justify-center rounded bg-deep-navy p-4 text-center text-sm text-muted-silver"
            >
              This photograph is unavailable right now.
            </div>
          )}
          <div data-processing-slot={p.id} className="min-h-6 text-sm">
            <ProcessingStatus initial={p.status} />
          </div>
          <div className="flex flex-wrap gap-3">
            {p.hasReviewContent ? (
              <Link href={`/memorials/${memorialId}/photographs/${p.id}/review`} className="btn btn-secondary">
                Review memories
              </Link>
            ) : null}
            <DeleteControl
              triggerLabel="Delete Photograph"
              triggerAriaLabel={`Delete Photograph ${i + 1} of ${memorialName}`}
              title={`Delete Photograph ${i + 1}?`}
              confirmLabel="Delete Photograph"
              action={deletePhotographAction}
              fields={{ photographId: p.id, memorialId }}
              description={
                <p>
                  This permanently deletes the photograph, its stored file, and any suggestions that are still awaiting
                  your review.
                </p>
              }
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
