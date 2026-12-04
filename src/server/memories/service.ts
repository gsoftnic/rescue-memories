import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { requireOwnedMemorial, requireOwnedRecord } from "../shared/ownership";
import type { MemoryRecord, MemoryRepository, NewMemory, SuggestionRecord } from "./repository";

export const MEMORY_TEXT_MAX = 5000;
const TEXT_MESSAGE = `Text must be between 1 and ${MEMORY_TEXT_MAX} characters`;

export interface MemoryServiceDeps {
  repo: MemoryRepository;
}

/** Validates a story, edit, or note: 1 to 5000 characters and not whitespace-only (Req 9.9, 9.10). */
function validateText(text: unknown): string {
  if (typeof text !== "string" || text.trim().length === 0 || text.length > MEMORY_TEXT_MAX) {
    throw new ValidationError("text", TEXT_MESSAGE);
  }
  return text;
}

/**
 * Every function takes the acting userId, resolves ownership first (404 on a miss, Req 9.14),
 * and changes state only because it was called, so nothing here runs on a schedule or as a
 * side effect of reanalysis (Req 9.13, 9.15). Reanalysis only inserts new suggestions elsewhere.
 */
export function createMemoryService({ repo }: MemoryServiceDeps) {
  async function ownedSuggestion(userId: string, suggestionId: string): Promise<SuggestionRecord> {
    await requireOwnedRecord(repo, userId, "suggestion", suggestionId);
    const suggestion = await repo.getSuggestion(suggestionId);
    if (!suggestion) throw new NotFoundError();
    return suggestion;
  }

  async function ownedMemory(userId: string, memoryId: string): Promise<MemoryRecord> {
    await requireOwnedRecord(repo, userId, "memory", memoryId);
    const memory = await repo.getMemory(memoryId);
    if (!memory) throw new NotFoundError();
    return memory;
  }

  function fromSuggestion(s: SuggestionRecord, fields: Pick<NewMemory, "text" | "provenance" | "reviewStatus" | "originalAiText">): NewMemory {
    return {
      memorialId: s.memorialId,
      photographId: s.photographId,
      sourceQuestionId: null,
      processingJobId: s.processingJobId,
      aiModelId: s.aiModelId,
      aiPromptVersion: s.aiPromptVersion,
      aiGeneratedAtUtc: s.aiGeneratedAtUtc,
      ...fields,
    };
  }

  const notPending = () => new ConflictError("This item is no longer awaiting review");

  return {
    /** Req 9.2: Memory with the suggestion's text unchanged, Family_Confirmed / Confirmed. */
    async confirmSuggestion(userId: string, suggestionId: string): Promise<MemoryRecord> {
      const s = await ownedSuggestion(userId, suggestionId);
      if (s.reviewStatus !== "PENDING_REVIEW") throw notPending();
      const memory = await repo.createMemoryFromSuggestion(
        s.id,
        fromSuggestion(s, { text: s.text, provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED", originalAiText: null }),
        "CONFIRMED",
      );
      if (!memory) throw notPending();
      return memory;
    },

    /** Req 9.3: Family_Edited / Pending_Review Memory, original AI text retained. */
    async editSuggestion(userId: string, suggestionId: string, text: string): Promise<MemoryRecord> {
      const s = await ownedSuggestion(userId, suggestionId);
      const edited = validateText(text);
      if (s.reviewStatus !== "PENDING_REVIEW") throw notPending();
      const memory = await repo.createMemoryFromSuggestion(
        s.id,
        fromSuggestion(s, { text: edited, provenance: "FAMILY_EDITED", reviewStatus: "PENDING_REVIEW", originalAiText: s.text }),
        "CONFIRMED",
      );
      if (!memory) throw notPending();
      return memory;
    },

    /** Req 9.4: keeps the edited text; records the prior version first. */
    async confirmEdited(userId: string, memoryId: string): Promise<MemoryRecord> {
      const m = await ownedMemory(userId, memoryId);
      const updated = await repo.updateMemoryWithVersion(
        m.id,
        { provenance: "FAMILY_EDITED", reviewStatus: "PENDING_REVIEW" },
        { provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED" },
      );
      if (!updated) throw new ConflictError("Only an edited memory awaiting review can be confirmed");
      return updated;
    },

    /** Req 9.5: status only; text is untouched. */
    async rejectSuggestion(userId: string, suggestionId: string): Promise<void> {
      const s = await ownedSuggestion(userId, suggestionId);
      if (!(await repo.transitionSuggestion(s.id, "PENDING_REVIEW", "REJECTED"))) throw notPending();
    },

    /** Req 9.6: back to Pending_Review, text unchanged. */
    async restoreSuggestion(userId: string, suggestionId: string): Promise<void> {
      const s = await ownedSuggestion(userId, suggestionId);
      if (!(await repo.transitionSuggestion(s.id, "REJECTED", "PENDING_REVIEW"))) {
        throw new ConflictError("Only a rejected suggestion can be restored");
      }
    },

    /** Req 9.7: Family_Provided / Pending_Review, optionally tied to a Photograph of the same Memorial. */
    async addFamilyMemory(
      userId: string,
      memorialId: string,
      text: string,
      photographId?: string | null,
    ): Promise<MemoryRecord> {
      await requireOwnedMemorial(repo, userId, memorialId);
      const body = validateText(text);
      if (photographId) {
        const photoMemorialId = await requireOwnedRecord(repo, userId, "photograph", photographId);
        if (photoMemorialId.id !== memorialId) throw new NotFoundError();
      }
      return repo.insertMemory({
        memorialId,
        photographId: photographId ?? null,
        sourceQuestionId: null,
        processingJobId: null,
        text: body,
        provenance: "FAMILY_PROVIDED",
        reviewStatus: "PENDING_REVIEW",
        originalAiText: null,
        aiModelId: null,
        aiPromptVersion: null,
        aiGeneratedAtUtc: null,
      });
    },

    /** Req 9.8. */
    async confirmFamilyMemory(userId: string, memoryId: string): Promise<MemoryRecord> {
      const m = await ownedMemory(userId, memoryId);
      const updated = await repo.updateMemoryWithVersion(
        m.id,
        { provenance: "FAMILY_PROVIDED", reviewStatus: "PENDING_REVIEW" },
        { provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED" },
      );
      if (!updated) throw new ConflictError("Only a family-provided memory awaiting review can be confirmed");
      return updated;
    },

    /** Prior versions of an owned Memory, oldest first (Req 10.10). */
    async listVersions(userId: string, memoryId: string) {
      const m = await ownedMemory(userId, memoryId);
      return repo.listVersions(m.id);
    },
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
