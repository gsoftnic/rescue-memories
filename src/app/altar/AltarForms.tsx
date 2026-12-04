"use client";

import { useActionState, useState } from "react";
import { createAltarAction, renameAltarAction, type AltarFormState } from "./actions";

const NAME_MAX = 80;

function NameField({ state, label, id }: { state: AltarFormState; label: string; id: string }) {
  const errorId = `${id}-error`;
  return (
    <div className="text-left">
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <input
        id={id}
        name="name"
        type="text"
        required
        maxLength={NAME_MAX}
        defaultValue={state.name}
        aria-invalid={state.error ? true : undefined}
        aria-describedby={state.error ? errorId : undefined}
        className="field mt-2"
      />
      {state.error ? (
        <p id={errorId} role="alert" className="mt-2 text-warm-ivory">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}

/** Shown to a user who has no Altar yet. The typed name stays in the field after an error. */
export function CreateAltarForm() {
  const [state, action, pending] = useActionState<AltarFormState, FormData>(createAltarAction, { name: "" });
  return (
    <section className="panel mx-auto max-w-xl">
      <h1 className="text-center">Create your Altar</h1>
      <p className="mt-3 text-center text-muted-silver">
        Your Altar is a private place for the people you remember. Give it a name your family would recognize.
      </p>
      <form action={action} className="mt-8 space-y-6">
        <NameField state={state} label="Altar name" id="create-altar-name" />
        <div className="text-center">
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending ? "Creating…" : "Create Altar"}
          </button>
        </div>
      </form>
    </section>
  );
}

export function RenameAltarForm({ altarId, currentName }: { altarId: string; currentName: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<AltarFormState, FormData>(async (prev, form) => {
    const next = await renameAltarAction(prev, form);
    if (next.saved) setOpen(false);
    return next;
  }, { name: currentName });

  if (!open) {
    return (
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        Rename Altar
      </button>
    );
  }
  return (
    <form action={action} className="max-w-md space-y-4">
      <input type="hidden" name="altarId" value={altarId} />
      <NameField state={state} label="Altar name" id="rename-altar-name" />
      <div className="flex gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save name"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
