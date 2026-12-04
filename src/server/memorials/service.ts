import { NotFoundError, ValidationError } from "../shared/errors";
import { requireOwnedAltar, requireOwnedMemorial } from "../shared/ownership";
import { boundedText } from "../shared/validation";
import type { MemorialFields, MemorialRecord, MemorialRepository } from "./repository";

export const MEMORIAL_NAME_MAX = 100;

export interface MemorialInput {
  name: string;
  birthDate?: Date | null;
  deathDate?: Date | null;
}

export interface MemorialUpdate {
  name?: string;
  birthDate?: Date | null;
  deathDate?: Date | null;
}

export interface MemorialServiceDeps {
  repo: MemorialRepository;
  now?: () => Date;
}

const nameSchema = boundedText("Name", MEMORIAL_NAME_MAX);
const NAME_MESSAGE = `Name must be between 1 and ${MEMORIAL_NAME_MAX} characters`;

function validateName(name: unknown): string {
  const result = nameSchema.safeParse(name);
  if (!result.success) throw new ValidationError("name", NAME_MESSAGE);
  return result.data;
}

function utcDay(d: Date): number {
  return Math.floor(d.getTime() / 86_400_000);
}

function validateDate(field: "birthDate" | "deathDate", value: Date | null | undefined, now: Date): Date | null {
  if (value === null || value === undefined) return null;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new ValidationError(field, `${field === "birthDate" ? "Birth" : "Death"} date is not a valid date`);
  }
  if (utcDay(value) > utcDay(now)) {
    throw new ValidationError(field, `${field === "birthDate" ? "Birth" : "Death"} date must not be in the future`);
  }
  return value;
}

function validateFields(input: { name: unknown; birthDate?: Date | null; deathDate?: Date | null }, now: Date): MemorialFields {
  const name = validateName(input.name);
  const birthDate = validateDate("birthDate", input.birthDate, now);
  const deathDate = validateDate("deathDate", input.deathDate, now);
  if (birthDate && deathDate && deathDate.getTime() < birthDate.getTime()) {
    throw new ValidationError("deathDate", "Death date must not be earlier than the birth date");
  }
  return { name, birthDate, deathDate };
}

export function createMemorialService({ repo, now = () => new Date() }: MemorialServiceDeps) {
  return {
    async createMemorial(userId: string, altarId: string, input: MemorialInput): Promise<MemorialRecord> {
      await requireOwnedAltar(repo, userId, altarId);
      const fields = validateFields(input, now());
      return repo.insertMemorial(altarId, fields);
    },

    async getMemorial(userId: string, memorialId: string): Promise<MemorialRecord> {
      await requireOwnedMemorial(repo, userId, memorialId);
      const row = await repo.getMemorial(memorialId);
      if (!row) throw new NotFoundError();
      return row;
    },

    /** Omitted fields keep their stored value; null clears a date. */
    async updateMemorial(userId: string, memorialId: string, update: MemorialUpdate): Promise<MemorialRecord> {
      await requireOwnedMemorial(repo, userId, memorialId);
      const current = await repo.getMemorial(memorialId);
      if (!current) throw new NotFoundError();
      const fields = validateFields(
        {
          name: update.name !== undefined ? update.name : current.name,
          birthDate: update.birthDate !== undefined ? update.birthDate : current.birthDate,
          deathDate: update.deathDate !== undefined ? update.deathDate : current.deathDate,
        },
        now(),
      );
      return repo.updateMemorialFields(memorialId, fields);
    },

    /** The portrait must be a Photograph of the same Memorial (Req 4.7). */
    async setPortrait(userId: string, memorialId: string, photographId: string): Promise<MemorialRecord> {
      await requireOwnedMemorial(repo, userId, memorialId);
      const photoMemorialId = await repo.findRecordMemorialId("photograph", photographId);
      if (photoMemorialId !== memorialId) throw new NotFoundError();
      return repo.updatePortrait(memorialId, photographId);
    },
  };
}

export type MemorialService = ReturnType<typeof createMemorialService>;
