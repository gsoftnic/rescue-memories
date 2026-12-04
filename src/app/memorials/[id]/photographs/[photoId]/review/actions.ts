"use server";

import { revalidatePath } from "next/cache";
import { UnauthenticatedError } from "@/server/shared/errors";
import { currentUserId } from "../../../../data";
import { memoryService, questionService } from "./data";
import { toReviewError, type ReviewResult } from "./review-model";

/**
 * Every action takes the acting user from the session only, then calls the
 * ownership-checked service function. Nothing the client sends identifies a user.
 */
async function run(op: (userId: string) => Promise<unknown>, success: string): Promise<ReviewResult> {
  try {
    const userId = await currentUserId();
    if (!userId) throw new UnauthenticatedError();
    await op(userId);
  } catch (e) {
    return toReviewError(e);
  }
  revalidatePath("/memorials/[id]/photographs/[photoId]/review", "page");
  revalidatePath("/memorials/[id]", "page");
  revalidatePath("/altar");
  return { ok: true, message: success };
}

export async function confirmSuggestionAction(suggestionId: string): Promise<ReviewResult> {
  return run((u) => memoryService().confirmSuggestion(u, String(suggestionId)), "Memory confirmed.");
}

export async function editSuggestionAction(suggestionId: string, text: string): Promise<ReviewResult> {
  return run(
    (u) => memoryService().editSuggestion(u, String(suggestionId), String(text)),
    "Your edit was saved. Confirm it when you are ready.",
  );
}

export async function rejectSuggestionAction(suggestionId: string): Promise<ReviewResult> {
  return run((u) => memoryService().rejectSuggestion(u, String(suggestionId)), "Suggestion rejected.");
}

export async function restoreSuggestionAction(suggestionId: string): Promise<ReviewResult> {
  return run((u) => memoryService().restoreSuggestion(u, String(suggestionId)), "Suggestion restored for review.");
}

export async function confirmEditedAction(memoryId: string): Promise<ReviewResult> {
  return run((u) => memoryService().confirmEdited(u, String(memoryId)), "Memory confirmed.");
}

export async function confirmFamilyMemoryAction(memoryId: string): Promise<ReviewResult> {
  return run((u) => memoryService().confirmFamilyMemory(u, String(memoryId)), "Memory confirmed.");
}

export async function addFamilyMemoryAction(
  memorialId: string,
  photographId: string,
  text: string,
): Promise<ReviewResult> {
  return run(
    (u) => memoryService().addFamilyMemory(u, String(memorialId), String(text), String(photographId)),
    "Your story was saved. Confirm it when you are ready.",
  );
}

export async function answerQuestionAction(questionId: string, answer: string): Promise<ReviewResult> {
  return run((u) => questionService().answerQuestion(u, String(questionId), String(answer)), "Your answer was saved.");
}

export async function skipQuestionAction(questionId: string): Promise<ReviewResult> {
  return run((u) => questionService().skipQuestion(u, String(questionId)), "Question skipped. You can answer it later.");
}
