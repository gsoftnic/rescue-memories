"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ConflictError, NotFoundError, UnauthenticatedError, ValidationError } from "@/server/shared/errors";
import { currentUserId, loadAltar, memorialService } from "./data";

export interface MemorialFormState {
  /** Submitted values, returned so fields keep the user's input on error. */
  name: string;
  birthDate: string;
  deathDate: string;
  /** Validation message and the field it belongs to. */
  error?: string;
  field?: "name" | "birthDate" | "deathDate";
}

export interface PortraitState {
  error?: string;
  saved?: boolean;
}

function readForm(form: FormData): MemorialFormState {
  return {
    name: String(form.get("name") ?? ""),
    birthDate: String(form.get("birthDate") ?? ""),
    deathDate: String(form.get("deathDate") ?? ""),
  };
}

/** Empty string clears a date; "YYYY-MM-DD" is read as a UTC day. Anything else is rejected. */
function parseDate(value: string, field: "birthDate" | "deathDate"): Date | null {
  if (value.trim() === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(field, `${field === "birthDate" ? "Birth" : "Death"} date is not a valid date`);
  }
  return d;
}

function toState(values: MemorialFormState, e: unknown): MemorialFormState {
  if (e instanceof ValidationError) {
    const field = e.field === "name" || e.field === "birthDate" || e.field === "deathDate" ? e.field : undefined;
    return { ...values, error: e.userMessage, field };
  }
  if (e instanceof ConflictError) return { ...values, error: e.userMessage };
  if (e instanceof UnauthenticatedError) return { ...values, error: "Please sign in again to continue." };
  if (e instanceof NotFoundError) return { ...values, error: "We could not find that memorial." };
  return { ...values, error: "We could not save that. Your memories are safe. Please try again." };
}

export async function createMemorialAction(_prev: MemorialFormState, form: FormData): Promise<MemorialFormState> {
  const values = readForm(form);
  let id: string;
  try {
    const userId = await currentUserId();
    if (!userId) throw new UnauthenticatedError();
    const altar = await loadAltar(userId);
    if (!altar) throw new ValidationError("name", "Create your Altar before adding a Memorial.");
    const created = await memorialService().createMemorial(userId, altar.id, {
      name: values.name,
      birthDate: parseDate(values.birthDate, "birthDate"),
      deathDate: parseDate(values.deathDate, "deathDate"),
    });
    id = created.id;
  } catch (e) {
    return toState(values, e);
  }
  revalidatePath("/altar");
  redirect(`/memorials/${id}`);
}

export async function updateMemorialAction(_prev: MemorialFormState, form: FormData): Promise<MemorialFormState> {
  const values = readForm(form);
  const memorialId = String(form.get("memorialId") ?? "");
  try {
    const userId = await currentUserId();
    if (!userId) throw new UnauthenticatedError();
    await memorialService().updateMemorial(userId, memorialId, {
      name: values.name,
      birthDate: parseDate(values.birthDate, "birthDate"),
      deathDate: parseDate(values.deathDate, "deathDate"),
    });
  } catch (e) {
    return toState(values, e);
  }
  revalidatePath("/altar");
  revalidatePath(`/memorials/${memorialId}`);
  redirect(`/memorials/${memorialId}`);
}

export async function setPortraitAction(_prev: PortraitState, form: FormData): Promise<PortraitState> {
  const memorialId = String(form.get("memorialId") ?? "");
  const photographId = String(form.get("photographId") ?? "");
  if (!photographId) return { error: "Choose a photograph first." };
  try {
    const userId = await currentUserId();
    if (!userId) throw new UnauthenticatedError();
    await memorialService().setPortrait(userId, memorialId, photographId);
  } catch (e) {
    if (e instanceof NotFoundError) return { error: "That photograph is not part of this memorial." };
    if (e instanceof UnauthenticatedError) return { error: "Please sign in again to continue." };
    return { error: "We could not save that. Please try again." };
  }
  revalidatePath("/altar");
  revalidatePath(`/memorials/${memorialId}`);
  return { saved: true };
}
