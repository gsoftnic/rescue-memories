import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import type {
  MemoryPatch,
  MemoryPrecondition,
  MemoryRecord,
  MemoryRepository,
  MemoryVersionRecord,
  NewMemory,
  ReviewStatus,
  SuggestionRecord,
} from "./repository";

/** In-memory MemoryRepository for tests. Seed with addSuggestion / addPhotograph. */
export class InMemoryMemoryRepository extends InMemoryOwnershipRepository implements MemoryRepository {
  private suggestions = new Map<string, SuggestionRecord>();
  private memories = new Map<string, MemoryRecord>();
  private versions: MemoryVersionRecord[] = [];
  private seq = 0;
  private lastTick = 0;

  /** Monotonic clock so updatedAt/createdAt ordering is observable in fast tests. */
  private now(): Date {
    this.lastTick = Math.max(this.lastTick + 1, Date.now());
    return new Date(this.lastTick);
  }

  addPhotograph(id: string, memorialId: string): void {
    this.addRecord("photograph", id, memorialId);
  }

  addSuggestion(s: Partial<SuggestionRecord> & Pick<SuggestionRecord, "id" | "photographId" | "memorialId" | "text">): void {
    const row: SuggestionRecord = {
      processingJobId: null,
      reviewStatus: "PENDING_REVIEW",
      aiModelId: null,
      aiPromptVersion: null,
      aiGeneratedAtUtc: null,
      ...s,
    };
    this.suggestions.set(row.id, row);
    this.addRecord("suggestion", row.id, row.memorialId);
    this.addRecord("photograph", row.photographId, row.memorialId);
  }

  async getSuggestion(id: string): Promise<SuggestionRecord | null> {
    const s = this.suggestions.get(id);
    return s ? { ...s } : null;
  }

  async getMemory(id: string): Promise<MemoryRecord | null> {
    const m = this.memories.get(id);
    return m ? { ...m } : null;
  }

  async listVersions(memoryId: string): Promise<MemoryVersionRecord[]> {
    return this.versions.filter((v) => v.memoryId === memoryId).map((v) => ({ ...v }));
  }

  async transitionSuggestion(id: string, from: ReviewStatus, to: ReviewStatus): Promise<boolean> {
    const s = this.suggestions.get(id);
    if (!s || s.reviewStatus !== from) return false;
    s.reviewStatus = to;
    return true;
  }

  async createMemoryFromSuggestion(
    suggestionId: string,
    memory: NewMemory,
    suggestionTo: ReviewStatus,
  ): Promise<MemoryRecord | null> {
    const s = this.suggestions.get(suggestionId);
    if (!s || s.reviewStatus !== "PENDING_REVIEW") return null;
    s.reviewStatus = suggestionTo;
    return this.insertMemory(memory);
  }

  async insertMemory(memory: NewMemory): Promise<MemoryRecord> {
    const at = this.now();
    const row: MemoryRecord = { ...memory, id: `mry_${++this.seq}`, createdAt: at, updatedAt: at };
    this.memories.set(row.id, row);
    this.addRecord("memory", row.id, row.memorialId);
    return { ...row };
  }

  async updateMemoryWithVersion(
    memoryId: string,
    expected: MemoryPrecondition,
    patch: MemoryPatch,
  ): Promise<MemoryRecord | null> {
    const m = this.memories.get(memoryId);
    if (!m || m.provenance !== expected.provenance || m.reviewStatus !== expected.reviewStatus) return null;
    const at = this.now();
    this.versions.push({ id: `ver_${++this.seq}`, memoryId, text: m.text, provenance: m.provenance, createdAt: at });
    Object.assign(m, patch, { updatedAt: at });
    return { ...m };
  }
}
