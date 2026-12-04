import { isDeletionIncomplete } from "@/server/deletion/service";

/**
 * Stays on screen until every failed Media_Store delete is gone (Req 14.4, 14.5).
 * Takes plain data so it can render without a database.
 */
export function IncompleteDeletionNotice({ failures }: { failures: { attempts: number }[] }) {
  if (failures.length === 0) return null;
  const incomplete = failures.some(isDeletionIncomplete);
  return (
    <section
      role="status"
      aria-label="Deletion status"
      data-deletion-notice={incomplete ? "incomplete" : "retrying"}
      className="rounded-lg border-2 border-marigold-orange bg-muted-blue px-4 py-3"
    >
      <p className="font-semibold">{incomplete ? "Deletion incomplete" : "Deletion still in progress"}</p>
      <p className="mt-1 text-muted-silver">
        {incomplete
          ? `${failures.length === 1 ? "One stored file" : `${failures.length} stored files`} could not be removed after several attempts. The rest of the deletion is done. We keep the file on a list and this notice stays until it is gone.`
          : `${failures.length === 1 ? "One stored file" : `${failures.length} stored files`} could not be removed yet. We are trying again every minute, and this notice stays until it is gone.`}
      </p>
    </section>
  );
}
