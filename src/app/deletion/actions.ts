"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { SESSION_COOKIE_NAME } from "@/server/auth";
import { DeletionFailedError, getDeletionService } from "@/server/deletion";
import { NotFoundError, UnauthenticatedError } from "@/server/shared/errors";
import { currentUserId, loadAltar } from "../altar/data";
import type { DeletionState } from "./state";

const FAILED = "The deletion failed. Nothing was removed. Please try again.";

function fail(e: unknown): DeletionState {
  if (e instanceof UnauthenticatedError) return { status: "error", message: "Please sign in again to continue." };
  // Unowned and missing look the same: never reveal which.
  if (e instanceof NotFoundError) return { status: "error", message: "That could not be found. It may already be deleted." };
  if (e instanceof DeletionFailedError) return { status: "error", message: FAILED };
  return { status: "error", message: FAILED };
}

async function requireUser(): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new UnauthenticatedError();
  return userId;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** redirect() throws, so it is always called outside try/catch. */
export async function deleteMemorialAction(_prev: DeletionState, form: FormData): Promise<DeletionState> {
  try {
    const userId = await requireUser();
    await (await getDeletionService()).deleteMemorial(userId, text(form, "memorialId"));
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/altar");
  redirect("/altar?deleted=memorial");
}

export async function deleteAltarAction(_prev: DeletionState, form: FormData): Promise<DeletionState> {
  try {
    const userId = await requireUser();
    const altar = await loadAltar(userId);
    // The Altar comes from the session; the typed name must match it exactly (Req 14.1).
    if (!altar || altar.id !== text(form, "altarId")) throw new NotFoundError();
    if (text(form, "confirmName") !== altar.name) {
      return { status: "error", message: "The name you typed does not match your Altar's name. Nothing was deleted." };
    }
    await (await getDeletionService()).deleteAltar(userId, altar.id);
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/altar");
  redirect("/altar?deleted=altar");
}

export async function deletePhotographAction(_prev: DeletionState, form: FormData): Promise<DeletionState> {
  const memorialId = text(form, "memorialId");
  const decision = text(form, "decision");
  try {
    const userId = await requireUser();
    const options = decision === "keep" || decision === "delete" ? { keepOrphanedMemory: decision === "keep" } : undefined;
    const result = await (await getDeletionService()).deletePhotograph(userId, text(form, "photographId"), options);
    if (result.status === "decision_required") return result;
  } catch (e) {
    return fail(e);
  }
  revalidatePath(`/memorials/${memorialId}`);
  redirect(`/memorials/${encodeURIComponent(memorialId)}?deleted=photograph`);
}

export async function deleteAccountAction(): Promise<DeletionState> {
  try {
    await (await getDeletionService()).deleteAccount(await requireUser());
  } catch (e) {
    return fail(e);
  }
  // The session row is gone with the account; clear the cookie too (Req 14.9).
  (await cookies()).delete(SESSION_COOKIE_NAME);
  redirect("/");
}
