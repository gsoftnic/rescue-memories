import { redirect } from "next/navigation";
import { MemorialForm } from "../MemorialForm";
import { currentUserId, loadAltar } from "../data";
import { Breadcrumb } from "@/components/Breadcrumb";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create a Memorial · Rescue Memories" };

export default async function NewMemorialPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/sign-in");
  const altar = await loadAltar(userId);
  if (!altar) redirect("/altar");

  return (
    <div className="mx-auto max-w-xl">
      <Breadcrumb altarName={altar.name} />
      <h1 className="mt-6 text-3xl">Create a Memorial</h1>
      <p className="mt-3 text-muted-silver">Who would you like to remember? You can add dates now or later.</p>
      <MemorialForm mode="create" cancelHref="/altar" />
    </div>
  );
}
