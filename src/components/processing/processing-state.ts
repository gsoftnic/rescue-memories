/**
 * Processing_State_Label derivation (Req 12.1-12.3, 6.10).
 * Pure and dependency-free so both the server page and client cards can use it.
 */

export type ProcessingStateLabel =
  | "Failed"
  | "Uploading"
  | "Waiting for recovery"
  | "Recovering memory"
  | "Awaiting family review"
  | "Confirmed"
  | "Memory recovered";

export type UploadState = "UPLOADING" | "AVAILABLE" | "REJECTED";
export type JobState = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export interface ProcessingStateInput {
  uploadStatus: UploadState;
  /** Status of the latest Processing_Job, or null when none exists yet. */
  jobStatus: JobState | null;
  /** Suggestions and Memories still in Pending_Review for this Photograph. */
  pendingReviewCount: number;
  /** Memories with review status Confirmed for this Photograph. */
  confirmedMemoryCount: number;
}

/**
 * First match wins:
 * rejected upload or Failed job > Uploading > Pending > Processing >
 * Completed with pending review > Completed with confirmed memory and none pending >
 * Completed otherwise.
 * An available photograph with no job yet is shown as "Waiting for recovery":
 * its job is created as soon as the upload completes, and no completed state may show early.
 */
export function getProcessingStateLabel(input: ProcessingStateInput): ProcessingStateLabel {
  const { uploadStatus, jobStatus, pendingReviewCount, confirmedMemoryCount } = input;
  if (uploadStatus === "REJECTED" || jobStatus === "FAILED") return "Failed";
  if (uploadStatus === "UPLOADING") return "Uploading";
  if (jobStatus === null || jobStatus === "PENDING") return "Waiting for recovery";
  if (jobStatus === "PROCESSING") return "Recovering memory";
  if (pendingReviewCount > 0) return "Awaiting family review";
  if (confirmedMemoryCount > 0) return "Confirmed";
  return "Memory recovered";
}

/** Short sentence explaining the state, with no codes or service names. */
export function getProcessingStateExplanation(label: ProcessingStateLabel): string {
  switch (label) {
    case "Uploading":
      return "Your photograph is being saved.";
    case "Waiting for recovery":
      return "Your photograph is in line to be looked at.";
    case "Recovering memory":
      return "We are looking closely at this photograph.";
    case "Memory recovered":
      return "A description is ready.";
    case "Awaiting family review":
      return "Suggestions are ready for your family to review.";
    case "Confirmed":
      return "Your family has confirmed a memory from this photograph.";
    case "Failed":
      return "We could not finish recovering this photograph. Nothing was lost, and you can try again.";
  }
}
