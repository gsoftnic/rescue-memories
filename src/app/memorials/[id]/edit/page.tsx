import { notFound, redirect } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { MemorialForm } from "../../MemorialForm";
import { currentUserId, loadMemorialPage } from "../../data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit Memorial · Rescue Memories" };

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function EditMemorialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await currentUserId();
  if (!userId) redirect("/sign-in");
  const data = await loadMemorialPage(userId, id);
  if (!data) notFound();
  const { memorial, altarName } = data;

  return (
    <div className="mx-auto max-w-xl">
      <Breadcrumb altarName={altarName} memorialName={memorial.name} />
      <h1 className="mt-6 text-3xl">Edit Memorial</h1>
      <MemorialForm
        mode="edit"
        memorialId={memorial.id}
        initial={{ name: memorial.name, birthDate: iso(memorial.birthDate), deathDate: iso(memorial.deathDate) }}
        cancelHref={`/memorials/${memorial.id}`}
      />
    </div>
  );
}
