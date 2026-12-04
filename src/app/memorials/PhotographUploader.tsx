"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Phase =
  | { kind: "idle" }
  | { kind: "uploading" }
  | { kind: "interrupted" }
  | { kind: "rejected"; reason: string }
  | { kind: "error"; message: string }
  | { kind: "done" };

/** Plain-language names for each failed upload check (Req 5.5). */
const REJECTION_TEXT: Record<string, string> = {
  size: "The file is empty or larger than 10 MB. Please choose a smaller photograph.",
  mime: "The file type is not supported. Please choose a JPEG, PNG, or WebP image.",
  extension: "The file name does not end in .jpg, .jpeg, .png, or .webp. Please choose a JPEG, PNG, or WebP image.",
  signature: "The file contents do not look like a JPEG, PNG, or WebP image. Please choose a different file.",
  agreement: "The file type and its contents do not match. Please choose a different file.",
};

function rejectionMessage(reason: string): string {
  return REJECTION_TEXT[reason] ?? "This file could not be accepted. Please choose a different photograph.";
}

class InterruptedError extends Error {}

/**
 * Photograph upload: AI notice (first upload only), file control, direct PUT to the signed URL,
 * then the complete call. Shows "Uploading" with no percentage (Req 12.9, 12.10).
 */
export function PhotographUploader({
  memorialId,
  memorialName,
  isFirstUpload,
}: {
  memorialId: string;
  memorialName: string;
  isFirstUpload: boolean;
}) {
  const router = useRouter();
  const inputId = useId();
  const noticeId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [noticeAccepted, setNoticeAccepted] = useState(!isFirstUpload);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  async function upload(file: File) {
    setLastFile(file);
    setPhase({ kind: "uploading" });
    try {
      let signed: Response;
      try {
        signed = await fetch("/api/media/sign-upload", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ memorialId, mime: file.type, size: file.size, fileName: file.name }),
        });
      } catch {
        throw new InterruptedError();
      }
      if (!signed.ok) {
        const body = (await signed.json().catch(() => null)) as { message?: string } | null;
        if (signed.status === 400 && body?.message) {
          setPhase({ kind: "error", message: body.message });
        } else if (signed.status === 429) {
          setPhase({ kind: "error", message: "Too many uploads just now. Please wait a moment and try again." });
        } else {
          setPhase({ kind: "interrupted" });
        }
        return;
      }
      const { url, photographId } = (await signed.json()) as { url: string; photographId: string };

      try {
        const put = await fetch(url, { method: "PUT", headers: { "content-type": file.type }, body: file });
        if (!put.ok) throw new InterruptedError();
      } catch {
        throw new InterruptedError();
      }

      let done: Response;
      try {
        done = await fetch("/api/media/complete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ photographId }),
        });
      } catch {
        throw new InterruptedError();
      }
      if (!done.ok) throw new InterruptedError();
      const result = (await done.json()) as { status: string; reason?: string };
      if (result.status === "Rejected") {
        setPhase({ kind: "rejected", reason: result.reason ?? "" });
        return;
      }
      setLastFile(null);
      setPhase({ kind: "done" });
      router.refresh();
    } catch (e) {
      if (e instanceof InterruptedError) setPhase({ kind: "interrupted" });
      else setPhase({ kind: "interrupted" });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const uploading = phase.kind === "uploading";

  return (
    <div className="space-y-4">
      {!noticeAccepted ? (
        <div className="space-y-4 rounded-lg border border-indigo-gray bg-muted-blue p-5">
          <p id={noticeId}>
            When you add a photograph, it is sent to an AI service so it can be described and gentle questions can be
            suggested. Nothing is shared with anyone else, and everything the AI suggests stays marked as a suggestion
            until your family confirms it.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setNoticeAccepted(true)}>
            I understand, continue
          </button>
        </div>
      ) : null}

      <div className="space-y-2">
        <label htmlFor={inputId} className="block font-semibold">
          Add a photograph of {memorialName}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          // Lets phones offer the camera or the photo library (Req 13.13).
          accept="image/jpeg,image/png,image/webp"
          disabled={!noticeAccepted || uploading}
          aria-describedby={!noticeAccepted ? noticeId : undefined}
          className="block min-h-11 w-full text-sm file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-muted-silver file:bg-transparent file:px-4 file:text-warm-ivory disabled:opacity-60"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <p className="text-sm text-muted-silver">JPEG, PNG, or WebP, up to 10 MB.</p>
      </div>

      <div role="status" aria-live="polite" className="space-y-3">
        {phase.kind === "uploading" ? <p>Uploading</p> : null}
        {phase.kind === "done" ? <p>Photograph added.</p> : null}
        {phase.kind === "rejected" ? <p>{rejectionMessage(phase.reason)}</p> : null}
        {phase.kind === "error" ? <p>{phase.message}</p> : null}
        {phase.kind === "interrupted" ? (
          <>
            <p>The upload was interrupted. Your photograph is safe on your device. Please try again.</p>
            {lastFile ? (
              <button type="button" className="btn btn-secondary" onClick={() => void upload(lastFile)}>
                Try again
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
