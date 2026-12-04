import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import type { JobPatch, JobRecord, JobRepository, JobStatus, StoreResultInput, StoreResultOutcome } from "./job-repository";

export interface StoredSuggestion {
  id: string;
  photographId: string;
  processingJobId: string;
  text: string;
  reviewStatus: "PENDING_REVIEW";
}

export interface StoredQuestion {
  id: string;
  memorialId: string;
  photographId: string;
  text: string;
  status: "OPEN";
}

export interface StoredDescription {
  description: string;
  modelId: string;
  promptVersion: string;
  generatedAtUtc: Date;
}

/** In-memory JobRepository for tests. Seed photographs with addPhotograph. */
export class InMemoryJobRepository extends InMemoryOwnershipRepository implements JobRepository {
  private jobs = new Map<string, JobRecord>();
  private photographs = new Map<string, string>(); // photographId -> memorialId
  private seq = 0;

  readonly suggestions: StoredSuggestion[] = [];
  readonly questions: StoredQuestion[] = [];
  readonly descriptions = new Map<string, StoredDescription>();

  /** Test hook: runs inside storeResult after staging, before commit. A throw aborts the whole write. */
  beforeCommit?: () => void;

  addPhotograph(id: string, memorialId: string): void {
    this.photographs.set(id, memorialId);
    this.addRecord("photograph", id, memorialId);
  }

  private copy(job: JobRecord): JobRecord {
    return { ...job };
  }

  private register(job: JobRecord): void {
    this.addRecord("job", job.id, job.memorialId);
  }

  async findJob(jobId: string): Promise<JobRecord | null> {
    const job = this.jobs.get(jobId);
    return job ? this.copy(job) : null;
  }

  async findActiveJobForPhotograph(photographId: string): Promise<JobRecord | null> {
    for (const job of this.jobs.values()) {
      if (job.photographId === photographId && (job.status === "PENDING" || job.status === "PROCESSING")) {
        return this.copy(job);
      }
    }
    return null;
  }

  async insertJob(photographId: string): Promise<JobRecord | null> {
    const memorialId = this.photographs.get(photographId);
    if (!memorialId) return null;
    const job: JobRecord = {
      id: `job-${++this.seq}`,
      photographId,
      memorialId,
      status: "PENDING",
      errorMessage: null,
      retryCount: 0,
      nextAttemptAt: null,
      startedAt: null,
      completedAt: null,
      aiModelId: null,
      aiPromptVersion: null,
      aiGeneratedAtUtc: null,
    };
    // Map insertion order doubles as creation order for claimNextPending.
    this.jobs.set(job.id, job);
    this.register(job);
    return this.copy(job);
  }

  async claimNextPending(now: Date): Promise<JobRecord | null> {
    for (const job of this.jobs.values()) {
      if (job.status !== "PENDING") continue;
      if (job.nextAttemptAt && job.nextAttemptAt.getTime() > now.getTime()) continue;
      job.status = "PROCESSING";
      job.startedAt = now;
      job.nextAttemptAt = null;
      return this.copy(job);
    }
    return null;
  }

  async listStaleProcessing(before: Date): Promise<JobRecord[]> {
    return [...this.jobs.values()]
      .filter((j) => j.status === "PROCESSING" && (!j.startedAt || j.startedAt.getTime() < before.getTime()))
      .map((j) => this.copy(j));
  }

  async transitionJob(jobId: string, from: readonly JobStatus[], patch: JobPatch): Promise<JobRecord | null> {
    const job = this.jobs.get(jobId);
    if (!job || !from.includes(job.status)) return null;
    Object.assign(job, patch);
    return this.copy(job);
  }

  async storeResult(input: StoreResultInput): Promise<StoreResultOutcome> {
    const job = this.jobs.get(input.jobId);
    if (!job) return "not_processing";
    if (job.status === "COMPLETED") return "already_completed";
    if (job.status !== "PROCESSING") return "not_processing";

    // Stage every write, then commit together so a failure leaves no partial state.
    const stagedSuggestions: StoredSuggestion[] = input.suggestions.map((text) => ({
      id: `sug-${++this.seq}`,
      photographId: input.photographId,
      processingJobId: input.jobId,
      text,
      reviewStatus: "PENDING_REVIEW",
    }));
    const stagedQuestions: StoredQuestion[] = input.questions.map((text) => ({
      id: `q-${++this.seq}`,
      memorialId: input.memorialId,
      photographId: input.photographId,
      text,
      status: "OPEN",
    }));
    const stagedDescription: StoredDescription = {
      description: input.description,
      modelId: input.provenance.modelId,
      promptVersion: input.provenance.promptVersion,
      generatedAtUtc: input.provenance.generatedAtUtc,
    };

    this.beforeCommit?.();

    this.suggestions.push(...stagedSuggestions);
    this.questions.push(...stagedQuestions);
    this.descriptions.set(input.photographId, stagedDescription);
    Object.assign(job, {
      status: "COMPLETED",
      completedAt: input.completedAt,
      errorMessage: null,
      nextAttemptAt: null,
      aiModelId: input.provenance.modelId,
      aiPromptVersion: input.provenance.promptVersion,
      aiGeneratedAtUtc: input.provenance.generatedAtUtc,
    } satisfies JobPatch & Partial<JobRecord>);
    return "stored";
  }
}
