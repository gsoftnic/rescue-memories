"use server";

import { revalidatePath } from "next/cache";
import { ConflictError, UnauthenticatedError, ValidationError } from "@/server/shared/errors";
import { altarService, currentUserId } from "./data";

export interface AltarFormState {
  /** Submitted value, returned so the field keeps the user's input on error. */
  name: string;
  error?: string;
  saved?: boolean;
}

async function run(name: string, op: (userId: string, name: string) => Promise<unknown>): Promise<AltarFormState> {
  try {
    const userId = await currentUserId();
    if (!userId) throw new UnauthenticatedError();
    await op(userId, name);
    revalidatePath("/altar");
    return { name, saved: true };
  } catch (e) {
    if (e instanceof ValidationError) return { name, error: e.userMessage };
    if (e instanceof ConflictError) return { name, error: e.userMessage };
    if (e instanceof UnauthenticatedError) return { name, error: "Please sign in again to continue." };
    return { name, error: "We could not save that. Your memories are safe. Please try again." };
  }
}

export async function createAltarAction(_prev: AltarFormState, form: FormData): Promise<AltarFormState> {
  const name = String(form.get("name") ?? "");
  return run(name, (userId, n) => altarService().createAltar(userId, n));
}

export async function renameAltarAction(_prev: AltarFormState, form: FormData): Promise<AltarFormState> {
  const name = String(form.get("name") ?? "");
  const altarId = String(form.get("altarId") ?? "");
  return run(name, (userId, n) => altarService().renameAltar(userId, altarId, n));
}
