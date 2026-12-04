import { ConflictError, NotFoundError } from "../shared/errors";
import { boundedText, parseOrThrow } from "../shared/validation";

/**
 * Altar as exposed by the service. There is intentionally no visibility field:
 * every Altar is private and no mechanism exists to publish one (Req 3.8).
 */
export interface Altar {
  id: string;
  ownerId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

export const ALTAR_NAME_MAX = 80;
const altarNameSchema = boundedText("Altar name", ALTAR_NAME_MAX);

export interface AltarRepository {
  findAltar(altarId: string): Promise<{ id: string; ownerId: string } | null>;
  findByOwner(ownerId: string): Promise<Altar | null>;
  /** Must throw `UniqueOwnerViolation` if the owner already has an Altar. */
  insert(ownerId: string, name: string): Promise<Altar>;
  updateName(altarId: string, name: string): Promise<Altar>;
}

/** Raised by repositories when the unique ownerId constraint is hit. */
export class UniqueOwnerViolation extends Error {}

const ALREADY_HAS_ALTAR = "You already have an Altar";

export function createAltarService(repo: AltarRepository) {
  return {
    async createAltar(userId: string, name: unknown): Promise<Altar> {
      const valid = parseOrThrow(altarNameSchema, name);
      if (await repo.findByOwner(userId)) throw new ConflictError(ALREADY_HAS_ALTAR);
      try {
        return await repo.insert(userId, valid);
      } catch (e) {
        // Concurrent create: the unique ownerId constraint is the real guard.
        if (e instanceof UniqueOwnerViolation) throw new ConflictError(ALREADY_HAS_ALTAR);
        throw e;
      }
    },

    async getAltarForUser(userId: string): Promise<Altar> {
      const altar = await repo.findByOwner(userId);
      if (!altar) throw new NotFoundError();
      return altar;
    },

    async renameAltar(userId: string, altarId: string, name: unknown): Promise<Altar> {
      // Ownership first so a non-owner gets the same 404 regardless of payload validity (Req 3.7, 13.3).
      const owned = await repo.findAltar(altarId);
      if (!owned || owned.ownerId !== userId) throw new NotFoundError();
      const valid = parseOrThrow(altarNameSchema, name);
      return repo.updateName(altarId, valid);
    },
  };
}

export type AltarService = ReturnType<typeof createAltarService>;
