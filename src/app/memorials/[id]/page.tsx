import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { CandleSlot } from "@/components/candle/CandleSlot";
import { DeleteControl } from "@/components/deletion/DeleteControl";
import { DeletionBanner } from "@/components/deletion/DeletionBanner";
import { IncompleteDeletionNotice } from "@/components/deletion/IncompleteDeletionNotice";
import { MemoryCard } from "@/components/provenance/MemoryCard";
import { formatLifeDates } from "../../altar/Niche";
import { deleteMemorialAction } from "../../deletion/actions";
import { loadDeletionFailures } from "../../deletion/data";
import { DELETED_MESSAGES, parseDeletedKind } from "../../deletion/state";
import { PhotographGrid } from "../PhotographGrid";
import { PhotographUploader } from "../PhotographUploader";
import { PortraitPicker } from "../PortraitPicker";
import { currentUserId, loadMemorialPage } from "../data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Memorial · Rescue Memories" };

export default async function MemorialPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deleted?: string | string[] }>;
}) {
  const { id } = await params;
  const deleted = parseDeletedKind((await searchParams).deleted);
  const userId = await currentUserId();
  if (!userId) redirect("/sign-in");
  const data = await loadMemorialPage(userId, id);
  if (!data) notFound();

  const { memorial, altarName, portraitUrl, photographs, memories, isFirstUpload } = data;
  const failures = await loadDeletionFailures(memorial.altarId);
  const dates = formatLifeDates(memorial.birthDate, memorial.deathDate);

  return (
    <div className="space-y-10">
      <Breadcrumb altarName={altarName} memorialName={memorial.name} />
      {deleted ? <DeletionBanner message={DELETED_MESSAGES[deleted]} /> : null}
      <IncompleteDeletionNotice failures={failures} />

      <header className="flex flex-col items-center gap-8 text-center sm:flex-row sm:items-end sm:gap-10 sm:text-left">
        {portraitUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={portraitUrl}
            alt={`Portrait of ${memorial.name}`}
            className="h-72 w-56 shrink-0 rounded-t-full border border-indigo-gray object-cover shadow-[0_0_56px_-18px_rgb(232_185_110/0.35)]"
          />
        ) : (
          <div
            role="img"
            aria-label={`No portrait yet for ${memorial.name}`}
            className="flex h-72 w-56 shrink-0 items-center justify-center rounded-t-full border border-indigo-gray bg-muted-blue font-serif text-7xl text-muted-silver"
          >
            {memorial.name.trim().charAt(0).toUpperCase()}
          </div>
        )}
        <div className="space-y-2">
          <h1 className="text-balance">{memorial.name}</h1>
          {dates ? <p className="text-lg text-muted-silver">{dates}</p> : null}
          <div data-candle-slot={memorial.id} className="min-h-6 pt-2 text-sm">
            <CandleSlot memorialId={memorial.id} size="lg" />
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2 sm:justify-start">
            <a href="#photographs" className="btn btn-primary">
              Add Photograph
            </a>
            <Link href={`/memorials/${memorial.id}/edit`} className="btn btn-secondary">
              Edit details
            </Link>
          </div>
        </div>
      </header>

      <section id="photographs" aria-labelledby="photographs-heading" className="space-y-6">
        <h2 id="photographs-heading">
          Photographs
        </h2>
        {photographs.length === 0 ? (
          <p className="text-muted-silver">
            No photographs yet. Add the first photograph of {memorial.name} and begin recovering the stories behind it.
          </p>
        ) : null}
        <PhotographUploader memorialId={memorial.id} memorialName={memorial.name} isFirstUpload={isFirstUpload} />
        <div data-photograph-slot={memorial.id}>
          <PhotographGrid photographs={photographs} memorialName={memorial.name} memorialId={memorial.id} />
        </div>
        <PortraitPicker
          memorialId={memorial.id}
          currentPortraitId={memorial.portraitId}
          photographs={photographs.map((p, i) => ({ id: p.id, url: p.url, label: `Photograph ${i + 1}` }))}
        />
      </section>

      <section aria-labelledby="memories-heading" data-memories-slot={memorial.id} className="space-y-6">
        <h2 id="memories-heading">
          Memories
        </h2>
        {memories.length === 0 ? (
          <p className="text-muted-silver">
            Every story begins with a memory. Review a photograph above to preserve the first one.
          </p>
        ) : (
          <ul className="space-y-6">
            {memories.map((m) => (
              <li key={m.id}>
                <MemoryCard
                  text={m.text}
                  provenance={m.provenance}
                  originalAiText={m.originalAiText}
                  sourceRemoved={m.sourceRemoved}
                  photographHref={
                    m.photographId ? `/memorials/${memorial.id}/photographs/${m.photographId}/review` : null
                  }
                />
                {m.confirmed ? null : <p className="mt-2 text-sm text-muted-silver">Awaiting your confirmation.</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="border-t border-indigo-gray pt-6">
        <summary className="quiet-summary">Manage this memorial</summary>
      <section aria-labelledby="delete-memorial-heading" className="mt-4 space-y-3">
        <h2 id="delete-memorial-heading" className="text-xl">
          Delete this Memorial
        </h2>
        <DeleteControl
          triggerLabel="Delete Memorial"
          triggerAriaLabel={`Delete Memorial for ${memorial.name}`}
          title={`Delete the Memorial for ${memorial.name}?`}
          confirmLabel="Delete Memorial permanently"
          action={deleteMemorialAction}
          fields={{ memorialId: memorial.id }}
          description={
            <p>
              This permanently deletes {memorial.name}, all of their Photographs and Memories, and the stored files. It
              cannot be undone.
            </p>
          }
        />
      </section>
      </details>
    </div>
  );
}
