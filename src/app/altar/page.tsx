import Link from "next/link";
import { redirect } from "next/navigation";
import { CandleGlyph } from "@/components/candle/CandleGlyph";
import { CandleSlot } from "@/components/candle/CandleSlot";
import { DeleteControl } from "@/components/deletion/DeleteControl";
import { DeletionBanner } from "@/components/deletion/DeletionBanner";
import { IncompleteDeletionNotice } from "@/components/deletion/IncompleteDeletionNotice";
import { EmptyState } from "@/components/StateViews";
import { deleteAccountAction, deleteAltarAction } from "../deletion/actions";
import { loadDeletionFailures } from "../deletion/data";
import { DELETED_MESSAGES, parseDeletedKind } from "../deletion/state";
import { CreateAltarForm, RenameAltarForm } from "./AltarForms";
import { Niche } from "./Niche";
import { currentUserId, loadAltar, loadNiches } from "./data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your Altar · Rescue Memories" };

function DeleteAccountControl() {
  return (
    <DeleteControl
      triggerLabel="Delete account"
      title="Delete your account?"
      confirmLabel="Delete account and everything in it"
      action={deleteAccountAction}
      description={
        <p>
          This permanently deletes your account, your Altar, every Memorial, Photograph and Memory, and all stored
          files. It cannot be undone.
        </p>
      }
    />
  );
}

export default async function AltarPage({ searchParams }: { searchParams: Promise<{ deleted?: string | string[] }> }) {
  const deleted = parseDeletedKind((await searchParams).deleted);
  const banner = deleted ? <DeletionBanner message={DELETED_MESSAGES[deleted]} /> : null;
  const userId = await currentUserId();
  if (!userId) redirect("/sign-in");

  const altar = await loadAltar(userId);
  if (!altar) {
    return (
      <div className="space-y-8">
        {banner}
        <CreateAltarForm />
        <section aria-labelledby="account-heading" className="space-y-3 text-center">
          <h2 id="account-heading" className="text-xl">
            Account
          </h2>
          <DeleteAccountControl />
        </section>
      </div>
    );
  }
  const failures = await loadDeletionFailures(altar.id);

  const niches = await loadNiches(altar.id, userId);

  return (
    <div className="space-y-10">
      {banner}
      <IncompleteDeletionNotice failures={failures} />
      <header className="space-y-4 text-center">
        <p className="text-sm text-muted-silver">Your family altar</p>
        <h1 className="text-balance">{altar.name}</h1>
        <div className="flex justify-center">
          <RenameAltarForm key={altar.name} altarId={altar.id} currentName={altar.name} />
        </div>
      </header>

      {niches.length === 0 ? (
        <EmptyState
          title="Every story begins with a memory"
          message="Preserve the first one today. Begin with a person you would like to remember."
          action={{ label: "Create first Memorial", href: "/memorials/new" }}
        >
          <div className="mt-6 flex justify-center">
            <CandleGlyph state="Unlit" />
          </div>
        </EmptyState>
      ) : (
        <section aria-labelledby="niches-heading" className="space-y-6">
          <h2 id="niches-heading" className="sr-only">
            Memorials
          </h2>
          <ul className="grid grid-cols-1 gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {niches.map((n) => (
              <Niche key={n.id} niche={n} candleSlot={<CandleSlot memorialId={n.id} size="lg" />} />
            ))}
          </ul>
          <div className="text-center">
            <Link href="/memorials/new" className="btn btn-secondary">
              Add a Memorial
            </Link>
          </div>
        </section>
      )}

      <details className="border-t border-indigo-gray pt-6">
        <summary className="quiet-summary">Manage this altar</summary>
        <section aria-labelledby="danger-heading" className="mt-4 space-y-4">
        <h2 id="danger-heading" className="text-xl">
          Delete
        </h2>
        <p className="text-muted-silver">These actions are permanent. You will be asked to confirm each one.</p>
        <div className="flex flex-wrap gap-3">
          <DeleteControl
            triggerLabel="Delete Altar"
            title="Delete this Altar?"
            confirmLabel="Delete Altar permanently"
            action={deleteAltarAction}
            fields={{ altarId: altar.id }}
            requireTyped={{ label: `Type "${altar.name}" to confirm`, value: altar.name, name: "confirmName" }}
            description={
              <p>
                This permanently deletes the Altar <strong className="text-warm-ivory">{altar.name}</strong>, all of its
                Memorials, Photographs and Memories, and their stored files.
              </p>
            }
          />
          <DeleteAccountControl />
        </div>
        </section>
      </details>
    </div>
  );
}
