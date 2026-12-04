"use client";

import { useEffect, useId, useRef } from "react";
import type { ReactNode, RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface ConfirmDialogProps {
  title: string;
  /** Focus returns here after the dialog closes (Req 16.7). */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** Called for Escape, the backdrop, and Cancel. Never submits (Req 14.11, 16.8). */
  onCancel: () => void;
  /** True while a deletion is running; Escape and backdrop are ignored then. */
  busy?: boolean;
  children: ReactNode;
}

/**
 * Modal dialog. Moves focus inside on open (to the first control with `data-autofocus`,
 * otherwise the first focusable control), keeps Tab and Shift+Tab inside, closes on Escape
 * without submitting, and returns focus to the opener on close.
 */
export function ConfirmDialog({ title, returnFocusRef, onCancel, busy = false, children }: ConfirmDialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(onCancel);
  const busyRef = useRef(busy);
  useEffect(() => {
    cancelRef.current = onCancel;
    busyRef.current = busy;
  });

  useEffect(() => {
    const panel = panelRef.current;
    const returnTarget = returnFocusRef.current;
    if (!panel) return;
    const items = () => Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    (panel.querySelector<HTMLElement>("[data-autofocus]") ?? items()[0] ?? panel).focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (busyRef.current) return;
        e.preventDefault();
        cancelRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const list = items();
      if (list.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      returnTarget?.focus();
    };
  }, [returnFocusRef]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-midnight-indigo/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-full w-full max-w-lg space-y-5 overflow-y-auto rounded-lg border border-candle-gold bg-deep-navy p-6 text-warm-ivory"
      >
        <h2 id={titleId} className="font-serif text-2xl">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
