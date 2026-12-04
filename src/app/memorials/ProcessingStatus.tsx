"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAnnounce } from "@/components/LiveRegion";
import { ProvenanceBadge } from "@/components/provenance/ProvenanceBadge";
import {
  getProcessingStateExplanation,
  getProcessingStateLabel,
} from "@/components/processing/processing-state";
import type { PhotographStatus } from "@/server/ai-processing/status";

/** Within the 2-4 s window; keeps UI updates well inside the 5 s limit (Req 6.11). */
export const POLL_INTERVAL_MS = 3000;

/** Processing_State_Label, live status, retry, and the Photo_Description reveal for one Photograph. */
export function ProcessingStatus({ initial }: { initial: PhotographStatus }) {
  const [status, setStatus] = useState(initial);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState(false);
  const announce = useAnnounce();

  const label = getProcessingStateLabel(status);
  const prevLabel = useRef(label);

  useEffect(() => {
    if (prevLabel.current === label) return;
    prevLabel.current = label;
    announce(
      label === "Failed" ? "Memory recovery did not finish. You can try again." : label,
      label === "Failed" ? "assertive" : "polite",
    );
  }, [label, announce]);

  const terminal = label === "Confirmed" || label === "Failed";
  const photographId = status.photographId;

  useEffect(() => {
    if (terminal) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        if (document.visibilityState !== "hidden") {
          const res = await fetch(`/api/photographs/${photographId}/status`, { cache: "no-store" });
          if (res.ok && !cancelled) setStatus((await res.json()) as PhotographStatus);
        }
      } catch {
        // Transient network failure: keep the current label and try again.
      }
      if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    timer = setTimeout(tick, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [photographId, terminal]);

  const retry = useCallback(async () => {
    if (!status.latestJobId) return;
    setRetrying(true);
    setRetryError(false);
    try {
      const res = await fetch(`/api/jobs/${status.latestJobId}/retry`, { method: "POST" });
      if (!res.ok) throw new Error("retry failed");
      setStatus((s) => ({ ...s, jobStatus: "PENDING", description: null }));
    } catch {
      setRetryError(true);
      announce("The retry did not start. Please try again.", "assertive");
    } finally {
      setRetrying(false);
    }
  }, [status.latestJobId, announce]);

  const failed = label === "Failed";
  // The retry control needs a job to retry; a rejected upload must be uploaded again.
  const canRetry = failed && status.uploadStatus !== "REJECTED" && status.latestJobId !== null;

  // Drives the display-only warm restoration of the photograph (globals.css `.artifact`).
  const recovering = label === "Uploading" || label === "Waiting for recovery" || label === "Recovering memory";

  return (
    <div className="space-y-2" data-recovery={recovering ? "pending" : "done"}>
      <p className="text-sm">
        <span
          data-processing-label={label}
          className={`inline-flex items-center rounded-full border px-3 py-0.5 font-semibold ${
            failed ? "border-marigold-orange text-warm-ivory" : "border-indigo-gray text-muted-silver"
          }`}
        >
          {label}
        </span>
      </p>
      <p className="text-sm text-muted-silver">{getProcessingStateExplanation(label)}</p>
      {canRetry ? (
        <button type="button" className="btn btn-secondary" onClick={retry} disabled={retrying}>
          {retrying ? "Retrying…" : "Try again"}
        </button>
      ) : null}
      {retryError ? (
        <p className="text-sm text-warm-ivory">We could not start the retry. Please try again in a moment.</p>
      ) : null}
      {status.description ? (
        <div key={status.latestJobId} className="description-reveal space-y-1">
          <ProvenanceBadge provenance="AI_GENERATED" />
          <p className="text-sm text-warm-ivory">{status.description}</p>
        </div>
      ) : null}
    </div>
  );
}
