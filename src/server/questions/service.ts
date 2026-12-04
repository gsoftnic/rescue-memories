import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { requireOwnedRecord } from "../shared/ownership";
import type { AnswerMemoryRecord, QuestionRecord, QuestionRepository } from "./repository";

export const ANSWER_MAX = 2000;
const ANSWER_MESSAGE = `Answer must be between 1 and ${ANSWER_MAX} characters`;

export interface QuestionServiceDeps {
  repo: QuestionRepository;
}

/** Req 8.6, 8.7: 1 to 2000 characters, not whitespace-only. */
function validateAnswer(answer: unknown): string {
  if (typeof answer !== "string" || answer.trim().length === 0 || answer.length > ANSWER_MAX) {
    throw new ValidationError("answer", ANSWER_MESSAGE);
  }
  return answer;
}

/** Ownership is resolved first (404 on a miss, Req 13.1), before the payload is validated. */
export function createQuestionService({ repo }: QuestionServiceDeps) {
  async function ownedQuestion(userId: string, questionId: string): Promise<QuestionRecord> {
    await requireOwnedRecord(repo, userId, "question", questionId);
    const question = await repo.getQuestion(questionId);
    if (!question) throw new NotFoundError();
    return question;
  }

  return {
    /**
     * Req 8.3, 8.5: stores a Family_Provided / Pending_Review Memory linked to the question and
     * Photograph and marks the question Answered, which also clears any Skipped mark.
     */
    async answerQuestion(userId: string, questionId: string, answer: string): Promise<AnswerMemoryRecord> {
      const q = await ownedQuestion(userId, questionId);
      const text = validateAnswer(answer);
      if (q.status === "ANSWERED") throw new ConflictError("This question has already been answered");
      const memory = await repo.answerQuestion(q.id, {
        memorialId: q.memorialId,
        photographId: q.photographId,
        sourceQuestionId: q.id,
        text,
      });
      if (!memory) throw new ConflictError("This question has already been answered");
      return memory;
    },

    /** Req 8.4: marks the question Skipped; it stays available for answering. Skipping again is a no-op. */
    async skipQuestion(userId: string, questionId: string): Promise<void> {
      const q = await ownedQuestion(userId, questionId);
      if (q.status === "SKIPPED") return;
      if (!(await repo.skipQuestion(q.id))) {
        const now = await repo.getQuestion(q.id);
        if (now?.status === "SKIPPED") return;
        throw new ConflictError("This question has already been answered");
      }
    },
  };
}

export type QuestionService = ReturnType<typeof createQuestionService>;
