import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import type { MemorialFields, MemorialRecord, MemorialRepository } from "./repository";

/** In-memory MemorialRepository for tests. */
export class InMemoryMemorialRepository extends InMemoryOwnershipRepository implements MemorialRepository {
  private rows = new Map<string, MemorialRecord>();
  private seq = 0;

  async getMemorial(memorialId: string): Promise<MemorialRecord | null> {
    const row = this.rows.get(memorialId);
    return row ? { ...row } : null;
  }

  async insertMemorial(altarId: string, fields: MemorialFields): Promise<MemorialRecord> {
    const now = new Date();
    const row: MemorialRecord = {
      id: `mem_${++this.seq}`,
      altarId,
      ...fields,
      portraitId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(row.id, row);
    this.addMemorial({ id: row.id, altarId });
    return { ...row };
  }

  async updateMemorialFields(memorialId: string, fields: MemorialFields): Promise<MemorialRecord> {
    const row = this.rows.get(memorialId)!;
    Object.assign(row, fields, { updatedAt: new Date() });
    return { ...row };
  }

  async updatePortrait(memorialId: string, photographId: string): Promise<MemorialRecord> {
    const row = this.rows.get(memorialId)!;
    row.portraitId = photographId;
    row.updatedAt = new Date();
    return { ...row };
  }
}
