import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import type { AnswerMemoryRecord, NewAnswerMemory, QuestionRecord, QuestionRepository } from "./repository";

/** In-memory QuestionRepository for tests. Seed with addQuestion. */
export class InMemoryQuestionRepository extends InMemoryOwnershipRepository implements QuestionRepository {
  private questions = new Map<string, QuestionRecord>();
  private memories: AnswerMemoryRecord[] = [];
  private seq = 0;

  addQuestion(q: Partial<QuestionRecord> & Pick<QuestionRecord, "id" | "memorialId" | "photographId">): void {
    const row: QuestionRecord = { text: "Who is in this photo?", status: "OPEN", ...q };
    this.questions.set(row.id, row);
    this.addRecord("question", row.id, row.memorialId);
    this.addRecord("photograph", row.photographId, row.memorialId);
  }

  async getQuestion(id: string): Promise<QuestionRecord | null> {
    const q = this.questions.get(id);
    return q ? { ...q } : null;
  }

  async answerQuestion(questionId: string, memory: NewAnswerMemory): Promise<AnswerMemoryRecord | null> {
    const q = this.questions.get(questionId);
    if (!q || (q.status !== "OPEN" && q.status !== "SKIPPED")) return null;
    q.status = "ANSWERED";
    const at = new Date();
    const row: AnswerMemoryRecord = {
      ...memory,
      id: `mry_${++this.seq}`,
      provenance: "FAMILY_PROVIDED",
      reviewStatus: "PENDING_REVIEW",
      createdAt: at,
      updatedAt: at,
    };
    this.memories.push(row);
    return { ...row };
  }

  async skipQuestion(questionId: string): Promise<boolean> {
    const q = this.questions.get(questionId);
    if (!q || q.status !== "OPEN") return false;
    q.status = "SKIPPED";
    return true;
  }

  async listMemoriesForQuestion(questionId: string): Promise<AnswerMemoryRecord[]> {
    return this.memories.filter((m) => m.sourceQuestionId === questionId).map((m) => ({ ...m }));
  }
}
