"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useAnnounce } from "../LiveRegion";
import { ConfirmDialog } from "./ConfirmDialog";
import { IDLE, type DeletionState } from "@/app/deletion/state";

export interface DeleteControlProps {
  /** Text of the button that opens the dialog, e.g. "Delete Memorial". */
  triggerLabel: string;
  /** Extra context for screen readers, e.g. the name of the item. */
  triggerAriaLabel?: string;
  triggerClassName?: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  action: (prev: DeletionState, form: FormData) => Promise<DeletionState>;
  /** Hidden fields sent with the form. The acting user is never sent; it comes from the session. */
  fields?: Record<string, string>;
  /** When set, the User must type this exact text before the confirm button is enabled (Req 14.1). */
  requireTyped?: { label: string; value: string; name: string };
}

export function DeleteControl(props: DeleteControlProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={props.triggerClassName ?? "btn btn-secondary"}
        aria-label={props.triggerAriaLabel}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {props.triggerLabel}
      </button>
      {open ? <DeleteDialog {...props} returnFocusRef={triggerRef} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DeleteDialog({
  title,
  description,
  confirmLabel,
  action,
  fields = {},
  requireTyped,
  returnFocusRef,
  onClose,
}: DeleteControlProps & { returnFocusRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  // Mounted only while open, so cancelling and reopening starts from a clean state.
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [typed, setTyped] = useState("");
  const announce = useAnnounce();
  const errorId = useId();
  const typedId = useId();

  useEffect(() => {
    if (state.status === "error") announce(state.message, "assertive");
  }, [state, announce]);

  const decisionNeeded = state.status === "decision_required";
  const nameOk = !requireTyped || typed === requireTyped.value;

  return (
    <ConfirmDialog title={title} returnFocusRef={returnFocusRef} onCancel={onClose} busy={pending}>
      <form action={formAction} className="space-y-5">
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <div className="space-y-2 text-muted-silver">{description}</div>

        {requireTyped ? (
          <div>
            <label htmlFor={typedId} className="block font-semibold text-warm-ivory">
              {requireTyped.label}
            </label>
            <input
              id={typedId}
              name={requireTyped.name}
              type="text"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              data-autofocus
              className="field mt-2"
            />
          </div>
        ) : null}

        {decisionNeeded ? (
          <fieldset className="space-y-3 rounded border border-candle-gold p-4">
            <legend className="px-1 font-semibold">
              {state.confirmedMemoryCount === 1
                ? "1 memory you confirmed came from this photograph."
                : `${state.confirmedMemoryCount} memories you confirmed came from this photograph.`}
            </legend>
            <label className="flex min-h-11 items-start gap-3">
              <input type="radio" name="decision" value="keep" required data-autofocus className="mt-1.5" />
              <span>Keep those memories. They will show that their source photograph was removed.</span>
            </label>
            <label className="flex min-h-11 items-start gap-3">
              <input type="radio" name="decision" value="delete" required className="mt-1.5" />
              <span>Delete those memories too.</span>
            </label>
          </fieldset>
        ) : null}

        {state.status === "error" ? (
          <p id={errorId} role="alert" className="rounded border border-marigold-orange px-3 py-2">
            {state.message}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={pending}
            {...(!requireTyped && !decisionNeeded ? { "data-autofocus": true } : {})}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending || !nameOk}>
            {pending ? "Deleting…" : decisionNeeded ? "Continue deletion" : confirmLabel}
          </button>
        </div>
      </form>
    </ConfirmDialog>
  );
}
