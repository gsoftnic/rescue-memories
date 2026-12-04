import { getDeletionDeps } from "@/server/deletion/default";

/** Unresolved Media_Store deletes for the Altar. The caller has already resolved the owned Altar. */
export async function loadDeletionFailures(altarId: string): Promise<{ attempts: number }[]> {
  try {
    const { repo } = await getDeletionDeps();
    return (await repo.listMediaDeletionFailures(altarId)).map((f) => ({ attempts: f.attempts }));
  } catch {
    // The notice is advisory; the page still has to render.
    return [];
  }
}
