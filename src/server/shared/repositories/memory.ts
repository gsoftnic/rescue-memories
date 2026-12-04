import type { AltarRef, MemorialRef, OwnershipRepository, RecordKind } from "./types";

/** In-memory implementation for tests. Seed it with the add* methods. */
export class InMemoryOwnershipRepository implements OwnershipRepository {
  private altars = new Map<string, AltarRef>();
  private memorials = new Map<string, MemorialRef>();
  private records = new Map<string, string>(); // `${kind}:${id}` -> memorialId

  addAltar(altar: AltarRef): void {
    this.altars.set(altar.id, { ...altar });
  }

  addMemorial(memorial: MemorialRef): void {
    this.memorials.set(memorial.id, { ...memorial });
  }

  addRecord(kind: RecordKind, id: string, memorialId: string): void {
    this.records.set(`${kind}:${id}`, memorialId);
  }

  async findAltar(altarId: string): Promise<AltarRef | null> {
    const found = this.altars.get(altarId);
    return found ? { ...found } : null;
  }

  async findMemorial(memorialId: string): Promise<MemorialRef | null> {
    const found = this.memorials.get(memorialId);
    return found ? { ...found } : null;
  }

  async findRecordMemorialId(kind: RecordKind, recordId: string): Promise<string | null> {
    return this.records.get(`${kind}:${recordId}`) ?? null;
  }
}
