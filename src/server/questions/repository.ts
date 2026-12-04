import type { PrismaClient, Prisma } from "@prisma/client";
import { createPrismaOwnershipRepository } from "../shared/repositories/prisma";
import type { OwnershipRepository } from "../shared/repositories/types";

export type QuestionStatus = "OPEN" | "SKIPPED" | "ANSWERED";

export interface QuestionRecord {
  id: string;
  memorialId: string;
  photographId: string;
  text: string;
  status: QuestionStatus;
}

/** The Family_Provided Memory stored for an answer. */
export interface AnswerMemoryRecord {
  id: string;
  memorialId: string;
  photographId: string | null;
  sourceQuestionId: string | null;
  text: string;
  provenance: "FAMILY_PROVIDED";
  reviewStatus: "PENDING_REVIEW";
  createdAt: Date;
  updatedAt: Date;
}

export interface NewAnswerMemory {
  memorialId: string;
  photographId: string;
  sourceQuestionId: string;
  text: string;
}

/**
 * Persistence used by the Question service. Each mutation carries a status precondition
 * and is atomic, so a failed or raced call leaves stored data unchanged.
 */
export interface QuestionRepository extends OwnershipRepository {
  getQuestion(questionId: string): Promise<QuestionRecord | null>;
  /**
   * Atomically moves the question from OPEN or SKIPPED to ANSWERED and creates the Memory.
   * Returns null (and writes nothing) if the question was not OPEN or SKIPPED.
   */
  answerQuestion(questionId: string, memory: NewAnswerMemory): Promise<AnswerMemoryRecord | null>;
  /** Moves OPEN -> SKIPPED. Returns false if the question was not OPEN. */
  skipQuestion(questionId: string): Promise<boolean>;
  listMemoriesForQuestion(questionId: string): Promise<AnswerMemoryRecord[]>;
}

const questionSelect = { id: true, memorialId: true, photographId: true, text: true, status: true } as const;

const memorySelect = {
  id: true,
  memorialId: true,
  photographId: true,
  sourceQuestionId: true,
  text: true,
  provenance: true,
  reviewStatus: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function createPrismaQuestionRepository(db: PrismaClient): QuestionRepository {
  return {
    ...createPrismaOwnershipRepository(db),

    getQuestion: (id) => db.contextualQuestion.findUnique({ where: { id }, select: questionSelect }),

    answerQuestion(questionId, memory) {
      return db.$transaction(async (tx: Prisma.TransactionClient) => {
        const moved = await tx.contextualQuestion.updateMany({
          where: { id: questionId, status: { in: ["OPEN", "SKIPPED"] } },
          data: { status: "ANSWERED" },
        });
        if (moved.count !== 1) return null;
        return (await tx.memory.create({
          data: { ...memory, provenance: "FAMILY_PROVIDED", reviewStatus: "PENDING_REVIEW" },
          select: memorySelect,
        })) as AnswerMemoryRecord;
      });
    },

    async skipQuestion(id) {
      const res = await db.contextualQuestion.updateMany({ where: { id, status: "OPEN" }, data: { status: "SKIPPED" } });
      return res.count === 1;
    },

    async listMemoriesForQuestion(questionId) {
      return (await db.memory.findMany({
        where: { sourceQuestionId: questionId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: memorySelect,
      })) as AnswerMemoryRecord[];
    },
  };
}
