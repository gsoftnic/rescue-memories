export type DeletionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  /** Photograph only: a confirmed Memory derives from it, so the User must choose keep or delete (Req 14.8). */
  | { status: "decision_required"; confirmedMemoryCount: number };

export const IDLE: DeletionState = { status: "idle" };

export type DeletedKind = "memorial" | "altar" | "photograph";

export const DELETED_MESSAGES: Record<DeletedKind, string> = {
  memorial: "The Memorial and everything in it was deleted.",
  altar: "Your Altar and everything in it was deleted.",
  photograph: "The Photograph was deleted.",
};

export function parseDeletedKind(value: string | string[] | undefined): DeletedKind | null {
  return value === "memorial" || value === "altar" || value === "photograph" ? value : null;
}
