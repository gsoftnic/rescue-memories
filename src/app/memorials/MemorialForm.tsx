"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  createMemorialAction,
  updateMemorialAction,
  type MemorialFormState,
} from "./actions";

const NAME_MAX = 100;

function Field({
  id,
  name,
  label,
  type,
  defaultValue,
  state,
  hint,
}: {
  id: string;
  name: "name" | "birthDate" | "deathDate";
  label: string;
  type: "text" | "date";
  defaultValue: string;
  state: MemorialFormState;
  hint?: string;
}) {
  const invalid = state.error && state.field === name;
  const errorId = `${id}-error`;
  return (
    <div className="text-left">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      {hint ? <p className="text-sm text-muted-silver">{hint}</p> : null}
      <input
        id={id}
        name={name}
        type={type}
        defaultValue={defaultValue}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? errorId : undefined}
        className="field mt-2"
      />
      {invalid ? (
        <p id={errorId} role="alert" className="mt-2 text-warm-ivory">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}

interface Props {
  mode: "create" | "edit";
  memorialId?: string;
  initial?: { name: string; birthDate: string; deathDate: string };
  cancelHref: string;
}

/** Create and edit form. A rejected submission returns the typed values, so nothing is lost. */
export function MemorialForm({ mode, memorialId, initial, cancelHref }: Props) {
  const [state, action, pending] = useActionState<MemorialFormState, FormData>(
    mode === "create" ? createMemorialAction : updateMemorialAction,
    initial ?? { name: "", birthDate: "", deathDate: "" },
  );
  // Errors with no matching field (for example a sign-in problem) are shown at form level.
  const formLevelError = state.error && !state.field ? state.error : null;
  return (
    <form action={action} className="mt-8 space-y-6">
      {memorialId ? <input type="hidden" name="memorialId" value={memorialId} /> : null}
      <Field
        id="memorial-name"
        name="name"
        label="Name"
        type="text"
        defaultValue={state.name}
        state={state}
        hint={`1 to ${NAME_MAX} characters`}
      />
      <Field id="memorial-birth" name="birthDate" label="Birth date (optional)" type="date" defaultValue={state.birthDate} state={state} />
      <Field id="memorial-death" name="deathDate" label="Death date (optional)" type="date" defaultValue={state.deathDate} state={state} />
      {formLevelError ? (
        <p role="alert" className="text-warm-ivory">
          {formLevelError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Create Memorial" : "Save changes"}
        </button>
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
      </div>
    </form>
  );
}
