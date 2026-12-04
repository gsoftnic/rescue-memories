import { NotFoundError } from "./errors";
import type { AltarRef, MemorialRef, OwnershipRepository, RecordKind } from "./repositories/types";

/**
 * Ownership resolves Record -> Memorial -> Altar -> User. Any miss, whether the
 * record is absent or owned by someone else, throws the same NotFoundError
 * (Req 3.7, 13.1-13.3).
 */

export async function requireOwnedAltar(repo: OwnershipRepository, userId: string, altarId: string): Promise<AltarRef> {
  const altar = await repo.findAltar(altarId);
  if (!altar || altar.ownerId !== userId) throw new NotFoundError();
  return altar;
}

export async function requireOwnedMemorial(
  repo: OwnershipRepository,
  userId: string,
  memorialId: string,
): Promise<MemorialRef> {
  const memorial = await repo.findMemorial(memorialId);
  if (!memorial) throw new NotFoundError();
  await requireOwnedAltar(repo, userId, memorial.altarId);
  return memorial;
}

/** Returns the owning Memorial of a photograph, memory, suggestion, question, or job. */
export async function requireOwnedRecord(
  repo: OwnershipRepository,
  userId: string,
  kind: RecordKind,
  recordId: string,
): Promise<MemorialRef> {
  const memorialId = await repo.findRecordMemorialId(kind, recordId);
  if (!memorialId) throw new NotFoundError();
  return requireOwnedMemorial(repo, userId, memorialId);
}
