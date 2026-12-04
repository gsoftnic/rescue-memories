import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { InMemoryQuestionRepository } from "./question-repository";
import { createQuestionService } from "./service";

let repo: InMemoryQuestionRepository;
let svc: ReturnType<typeof createQuestionService>;

beforeEach(() => {
  repo = new InMemoryQuestionRepository();
  repo.addAltar({ id: "altarA", ownerId: "A" });
  repo.addAltar({ id: "altarB", ownerId: "B" });
  repo.addMemorial({ id: "memA", altarId: "altarA" });
  repo.addMemorial({ id: "memB", altarId: "altarB" });
  repo.addQuestion({ id: "q1", memorialId: "memA", photographId: "p1" });
  repo.addQuestion({ id: "qB", memorialId: "memB", photographId: "pB" });
  svc = createQuestionService({ repo });
});

describe("question service", () => {
  it("stores a Family_Provided memory linked to the question and photograph", async () => {
    const m = await svc.answerQuestion("A", "q1", "My aunt Rosa.");
    expect(m).toMatchObject({ text: "My aunt Rosa.", provenance: "FAMILY_PROVIDED", reviewStatus: "PENDING_REVIEW", sourceQuestionId: "q1", photographId: "p1", memorialId: "memA" });
    expect((await repo.getQuestion("q1"))!.status).toBe("ANSWERED");
    await expect(svc.answerQuestion("A", "q1", "Again")).rejects.toBeInstanceOf(ConflictError);
    expect(await repo.listMemoriesForQuestion("q1")).toHaveLength(1);
  });

  it("skips, then answering clears the Skipped mark", async () => {
    await svc.skipQuestion("A", "q1");
    expect((await repo.getQuestion("q1"))!.status).toBe("SKIPPED");
    await svc.skipQuestion("A", "q1");
    await svc.answerQuestion("A", "q1", "Rosa");
    expect((await repo.getQuestion("q1"))!.status).toBe("ANSWERED");
    await expect(svc.skipQuestion("A", "q1")).rejects.toBeInstanceOf(ConflictError);
  });

  it.each(["", "   \n", "x".repeat(2001)])("rejects invalid answer and stores nothing", async (bad) => {
    await expect(svc.answerQuestion("A", "q1", bad)).rejects.toBeInstanceOf(ValidationError);
    expect((await repo.getQuestion("q1"))!.status).toBe("OPEN");
    expect(await repo.listMemoriesForQuestion("q1")).toHaveLength(0);
  });

  it("accepts boundary lengths 1 and 2000", async () => {
    await svc.answerQuestion("A", "q1", "x".repeat(2000));
    repo.addQuestion({ id: "q2", memorialId: "memA", photographId: "p1" });
    await svc.answerQuestion("A", "q2", "x");
  });

  it("denies other users identically and leaves data unchanged", async () => {
    for (const run of [
      () => svc.answerQuestion("A", "qB", "hi"),
      () => svc.answerQuestion("A", "qB", ""),
      () => svc.skipQuestion("A", "qB"),
      () => svc.skipQuestion("A", "missing"),
    ]) {
      await expect(run()).rejects.toBeInstanceOf(NotFoundError);
    }
    expect((await repo.getQuestion("qB"))!.status).toBe("OPEN");
    expect(await repo.listMemoriesForQuestion("qB")).toHaveLength(0);
  });
});
