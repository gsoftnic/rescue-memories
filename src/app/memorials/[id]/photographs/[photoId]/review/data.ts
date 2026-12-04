import { getPhotographStatus, type PhotographStatus } from "@/server/ai-processing/status";
import { createMemoryService, createPrismaMemoryRepository } from "@/server/memories";
import { createPrismaQuestionRepository, createQuestionService } from "@/server/questions";
import { db } from "@/server/shared/db";
import { getPhotoAltText, type Provenance } from "@/components/provenance/provenance";
import { loadMemorialPage } from "../../../../data";

export function memoryService() {
  return createMemoryService({ repo: createPrismaMemoryRepository(db) });
}

export function questionService() {
  return createQuestionService({ repo: createPrismaQuestionRepository(db) });
}

export interface ReviewSuggestion {
  id: string;
  text: string;
  rejected: boolean;
}

export interface ReviewMemory {
  id: string;
  text: string;
  provenance: Provenance;
  confirmed: boolean;
  originalAiText: string | null;
}

export interface ReviewQuestion {
  id: string;
  text: string;
  skipped: boolean;
}

export interface ReviewPageData {
  memorialId: string;
  memorialName: string;
  altarName: string;
  photographId: string;
  photoUrl: string | null;
  photoAlt: string;
  status: PhotographStatus;
  suggestions: ReviewSuggestion[];
  memories: ReviewMemory[];
  questions: ReviewQuestion[];
}

/** Null for unowned, missing, or mismatched Memorial/Photograph pairs alike (caller renders not-found). */
export async function loadReviewPage(
  userId: string,
  memorialId: string,
  photographId: string,
): Promise<ReviewPageData | null> {
  const page = await loadMemorialPage(userId, memorialId);
  if (!page) return null;
  const photo = page.photographs.find((p) => p.id === photographId);
  if (!photo) return null;

  // The Memorial page load is ownership-checked and lists only this Memorial's photographs,
  // so a match above means the pair is owned and consistent.
  const [status, suggestions, memories, questions] = await Promise.all([
    getPhotographStatus(db, userId, photographId),
    db.memorySuggestion.findMany({
      where: { photographId, reviewStatus: { in: ["PENDING_REVIEW", "REJECTED"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, text: true, reviewStatus: true },
    }),
    db.memory.findMany({
      where: { photographId, memorialId, reviewStatus: { not: "REJECTED" } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, text: true, provenance: true, reviewStatus: true, originalAiText: true },
    }),
    db.contextualQuestion.findMany({
      where: { photographId, memorialId, status: { in: ["OPEN", "SKIPPED"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, text: true, status: true },
    }),
  ]);

  return {
    memorialId,
    memorialName: page.memorial.name,
    altarName: page.altarName,
    photographId,
    photoUrl: photo.url,
    photoAlt: getPhotoAltText({ description: status.description }),
    status,
    suggestions: suggestions.map((s) => ({ id: s.id, text: s.text, rejected: s.reviewStatus === "REJECTED" })),
    memories: memories.map((m) => ({
      id: m.id,
      text: m.text,
      provenance: m.provenance,
      confirmed: m.reviewStatus === "CONFIRMED",
      originalAiText: m.originalAiText,
    })),
    questions: questions.map((q) => ({ id: q.id, text: q.text, skipped: q.status === "SKIPPED" })),
  };
}
