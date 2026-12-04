import type { AltarRef, MemorialRef, RecordKind } from "../shared/repositories/types";
import type {
  ConfirmedMemoryDecision,
  DeletionRepository,
  MediaDeletionRetryRecord,
  PhotographInfo,
} from "./repository";

export interface MemMemory {
  id: string;
  memorialId: string;
  photographId: string | null;
  confirmed: boolean;
}
export interface MemJob {
  id: string;
  photographId: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
}
export interface MemChild {
  id: string;
  photographId: string;
}

/** In-memory implementation for tests. Seed with the add* methods; inspect the public collections. */
export class InMemoryDeletionRepository implements DeletionRepository {
  users = new Set<string>();
  altars = new Map<string, AltarRef>();
  memorials = new Map<string, MemorialRef>();
  photographs = new Map<string, PhotographInfo>();
  memories = new Map<string, MemMemory>();
  jobs = new Map<string, MemJob>();
  suggestions = new Map<string, MemChild>();
  questions = new Map<string, MemChild>();
  retries = new Map<string, MediaDeletionRetryRecord>();
  /** Job ids that were running/pending when their records were deleted. */
  cancelledJobIds: string[] = [];
  /** When true, `delete*Records` throws before changing anything (simulates a DB failure). */
  failRecordDeletion = false;
  private seq = 0;

  addUser(id: string): void {
    this.users.add(id);
  }
  addAltar(a: AltarRef): void {
    this.altars.set(a.id, { ...a });
  }
  addMemorial(m: MemorialRef): void {
    this.memorials.set(m.id, { ...m });
  }
  addPhotograph(p: PhotographInfo): void {
    this.photographs.set(p.id, { ...p });
  }
  addMemory(m: MemMemory): void {
    this.memories.set(m.id, { ...m });
  }
  addJob(j: MemJob): void {
    this.jobs.set(j.id, { ...j });
  }
  addSuggestion(s: MemChild): void {
    this.suggestions.set(s.id, { ...s });
  }
  addQuestion(q: MemChild): void {
    this.questions.set(q.id, { ...q });
  }

  // OwnershipRepository
  async findAltar(altarId: string) {
    const a = this.altars.get(altarId);
    return a ? { ...a } : null;
  }
  async findMemorial(memorialId: string) {
    const m = this.memorials.get(memorialId);
    return m ? { ...m } : null;
  }
  async findRecordMemorialId(kind: RecordKind, recordId: string) {
    switch (kind) {
      case "photograph":
        return this.photographs.get(recordId)?.memorialId ?? null;
      case "memory":
        return this.memories.get(recordId)?.memorialId ?? null;
      case "suggestion":
      case "question":
      case "job": {
        const map = kind === "job" ? this.jobs : kind === "suggestion" ? this.suggestions : this.questions;
        const photographId = map.get(recordId)?.photographId;
        return photographId ? (this.photographs.get(photographId)?.memorialId ?? null) : null;
      }
    }
  }

  // DeletionRepository
  async findAltarIdForOwner(userId: string) {
    for (const a of this.altars.values()) if (a.ownerId === userId) return a.id;
    return null;
  }
  async findPhotograph(photographId: string) {
    const p = this.photographs.get(photographId);
    return p ? { ...p } : null;
  }
  async listMemorialStorageKeys(memorialId: string) {
    return [...this.photographs.values()].filter((p) => p.memorialId === memorialId).map((p) => p.storageKey);
  }
  async listAltarStorageKeys(altarId: string) {
    const ids = this.memorialIdsOfAltar(altarId);
    return [...this.photographs.values()].filter((p) => ids.has(p.memorialId)).map((p) => p.storageKey);
  }
  async countConfirmedMemoriesForPhotograph(photographId: string) {
    return [...this.memories.values()].filter((m) => m.photographId === photographId && m.confirmed).length;
  }

  async deleteMemorialRecords(memorialId: string) {
    this.assertCanDelete();
    this.removeMemorials(new Set([memorialId]));
  }
  async deleteAltarRecords(altarId: string) {
    this.assertCanDelete();
    this.removeMemorials(this.memorialIdsOfAltar(altarId));
    this.altars.delete(altarId);
  }
  async deleteAccountRecords(userId: string) {
    this.assertCanDelete();
    for (const a of [...this.altars.values()]) {
      if (a.ownerId !== userId) continue;
      this.removeMemorials(this.memorialIdsOfAltar(a.id));
      this.altars.delete(a.id);
    }
    this.users.delete(userId);
  }
  async deletePhotographRecords(photographId: string, decision: ConfirmedMemoryDecision) {
    this.assertCanDelete();
    for (const m of [...this.memories.values()]) {
      if (m.photographId !== photographId) continue;
      if (decision === "delete" && m.confirmed) this.memories.delete(m.id);
      else m.photographId = null;
    }
    this.removePhotographChildren(new Set([photographId]));
    this.photographs.delete(photographId);
  }

  async recordMediaDeletionFailures(storageKeys: string[], altarId: string | null) {
    for (const storageKey of storageKeys) {
      if ([...this.retries.values()].some((r) => r.storageKey === storageKey)) continue;
      const id = `retry-${++this.seq}`;
      this.retries.set(id, { id, storageKey, altarId, attempts: 0, lastAttempt: null, createdAt: new Date() });
    }
  }
  async listDueMediaDeletionRetries(now: Date, intervalMs: number, maxAttempts: number) {
    return [...this.retries.values()]
      .filter((r) => r.attempts < maxAttempts && (r.lastAttempt ?? r.createdAt).getTime() <= now.getTime() - intervalMs)
      .map((r) => ({ ...r }));
  }
  async markMediaDeletionRetryAttempt(id: string, now: Date) {
    const r = this.retries.get(id);
    if (r) {
      r.attempts += 1;
      r.lastAttempt = now;
    }
  }
  async removeMediaDeletionRetry(id: string) {
    this.retries.delete(id);
  }
  async listMediaDeletionFailures(altarId?: string) {
    return [...this.retries.values()].filter((r) => !altarId || r.altarId === altarId).map((r) => ({ ...r }));
  }

  private assertCanDelete(): void {
    if (this.failRecordDeletion) throw new Error("simulated database failure");
  }
  private memorialIdsOfAltar(altarId: string): Set<string> {
    return new Set([...this.memorials.values()].filter((m) => m.altarId === altarId).map((m) => m.id));
  }
  private removeMemorials(memorialIds: Set<string>): void {
    const photoIds = new Set(
      [...this.photographs.values()].filter((p) => memorialIds.has(p.memorialId)).map((p) => p.id),
    );
    this.removePhotographChildren(photoIds);
    for (const id of photoIds) this.photographs.delete(id);
    for (const m of [...this.memories.values()]) if (memorialIds.has(m.memorialId)) this.memories.delete(m.id);
    for (const id of memorialIds) this.memorials.delete(id);
  }
  private removePhotographChildren(photoIds: Set<string>): void {
    for (const j of [...this.jobs.values()]) {
      if (!photoIds.has(j.photographId)) continue;
      if (j.status === "PENDING" || j.status === "PROCESSING") this.cancelledJobIds.push(j.id);
      this.jobs.delete(j.id);
    }
    for (const s of [...this.suggestions.values()]) if (photoIds.has(s.photographId)) this.suggestions.delete(s.id);
    for (const q of [...this.questions.values()]) if (photoIds.has(q.photographId)) this.questions.delete(q.id);
  }
}
