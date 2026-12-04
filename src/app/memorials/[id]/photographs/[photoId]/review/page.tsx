import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { CandleSlot } from "@/components/candle/CandleSlot";
import { currentUserId } from "../../../../data";
import { loadReviewPage } from "./data";
import { ReviewPanel } from "./ReviewPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review memories · Rescue Memories" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  const userId = await currentUserId();
  if (!userId) redirect("/sign-in");
  const data = await loadReviewPage(userId, id, photoId);
  if (!data) notFound();

  return (
    <div className="space-y-8">
      <div className="space-y-1">
      <Breadcrumb altarName={data.altarName} memorialName={data.memorialName} />
      <div>
        <Link href={`/memorials/${data.memorialId}`} className="nav-link">
          <span aria-hidden="true">←&nbsp;</span>Back to {data.memorialName}
        </Link>
      </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div>
          <h1>Review memories</h1>
          <p className="mt-2 text-muted-silver">
            Confirm what is true, change what is not, and add what only your family knows.
          </p>
        </div>
        <CandleSlot memorialId={data.memorialId} size="lg" />
      </div>

      {/* One column below 768 px (Req 16.14); photograph beside the review content from 768 px. */}
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-start">
        <div className="md:sticky md:top-4">
          {data.photoUrl ? (
            <div className="photo-print">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={data.photoUrl} alt={data.photoAlt} style={{ maxHeight: "40rem" }} />
            </div>
          ) : (
            <div
              role="img"
              aria-label={`This photograph of ${data.memorialName} is unavailable right now`}
              className="flex min-h-40 items-center justify-center rounded-lg border border-indigo-gray bg-deep-navy p-4 text-center text-muted-silver"
            >
              This photograph is unavailable right now.
            </div>
          )}
        </div>
        <ReviewPanel
          memorialId={data.memorialId}
          photographId={data.photographId}
          status={data.status}
          suggestions={data.suggestions}
          memories={data.memories}
          questions={data.questions}
        />
      </div>
    </div>
  );
}
