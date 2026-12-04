"use client";

import { useActionState } from "react";
import { setPortraitAction, type PortraitState } from "./actions";

export interface PortraitOption {
  id: string;
  label: string;
  url: string | null;
}

/** Lets the User choose one of this Memorial's Photographs as its portrait. */
export function PortraitPicker({
  memorialId,
  photographs,
  currentPortraitId,
}: {
  memorialId: string;
  photographs: PortraitOption[];
  currentPortraitId: string | null;
}) {
  const [state, action, pending] = useActionState<PortraitState, FormData>(setPortraitAction, {});
  if (photographs.length === 0) return null;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="memorialId" value={memorialId} />
      <fieldset>
        <legend className="font-semibold">Choose a portrait</legend>
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photographs.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-11 cursor-pointer flex-col items-center gap-2 rounded-md border border-indigo-gray p-2 text-sm has-[:checked]:border-warm-ivory">
                <input type="radio" name="photographId" value={p.id} defaultChecked={p.id === currentPortraitId} />
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt="" className="h-24 w-full rounded object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex h-24 w-full items-center justify-center rounded bg-muted-blue" />
                )}
                <span>{p.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <button type="submit" disabled={pending} className="btn btn-secondary">
        {pending ? "Saving…" : "Use as portrait"}
      </button>
      <div role="status" aria-live="polite">
        {state.error ? <p>{state.error}</p> : null}
        {state.saved ? <p>Portrait updated.</p> : null}
      </div>
    </form>
  );
}
