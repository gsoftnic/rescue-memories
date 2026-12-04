import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { InMemoryMemoryRepository } from "./memory-repository";
import { createMemoryService } from "./service";

let repo: InMemoryMemoryRepository;
let svc: ReturnType<typeof createMemoryService>;

beforeEach(() => {
  repo = new InMemoryMemoryRepository();
  repo.addAltar({ id: "altarA", ownerId: "A" });
  repo.addAltar({ id: "altarB", ownerId: "B" });
  repo.addMemorial({ id: "memA", altarId: "altarA" });
  repo.addMemorial({ id: "memB", altarId: "altarB" });
  repo.addSuggestion({ id: "s1", photographId: "p1", memorialId: "memA", text: "A woman by a window.", aiModelId: "m", aiPromptVersion: "v1" });
  repo.addSuggestion({ id: "sB", photographId: "pB", memorialId: "memB", text: "Other family." });
  svc = createMemoryService({ repo });
});

describe("memory service", () => {
  it("confirms a suggestion with unchanged text and AI metadata", async () => {
    const m = await svc.confirmSuggestion("A", "s1");
    expect(m).toMatchObject({ text: "A woman by a window.", provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED", photographId: "p1", aiModelId: "m" });
    expect((await repo.getSuggestion("s1"))!.text).toBe("A woman by a window.");
    await expect(svc.confirmSuggestion("A", "s1")).rejects.toBeInstanceOf(ConflictError);
  });

  it("edits a suggestion, keeps the original AI text, then confirms with a version row", async () => {
    const m = await svc.editSuggestion("A", "s1", "My grandmother by the kitchen window.");
    expect(m).toMatchObject({ provenance: "FAMILY_EDITED", reviewStatus: "PENDING_REVIEW", originalAiText: "A woman by a window." });
    const c = await svc.confirmEdited("A", m.id);
    expect(c).toMatchObject({ provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED", text: "My grandmother by the kitchen window." });
    expect(c.updatedAt.getTime()).toBeGreaterThan(m.updatedAt.getTime());
    expect(await svc.listVersions("A", m.id)).toMatchObject([{ text: "My grandmother by the kitchen window.", provenance: "FAMILY_EDITED" }]);
    await expect(svc.confirmEdited("A", m.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects then restores a suggestion without changing its text", async () => {
    await svc.rejectSuggestion("A", "s1");
    expect((await repo.getSuggestion("s1"))!.reviewStatus).toBe("REJECTED");
    await expect(svc.confirmSuggestion("A", "s1")).rejects.toBeInstanceOf(ConflictError);
    await svc.restoreSuggestion("A", "s1");
    expect(await repo.getSuggestion("s1")).toMatchObject({ reviewStatus: "PENDING_REVIEW", text: "A woman by a window." });
  });

  it("adds and confirms a family memory", async () => {
    const m = await svc.addFamilyMemory("A", "memA", "Born in Lisbon.", "p1");
    expect(m).toMatchObject({ provenance: "FAMILY_PROVIDED", reviewStatus: "PENDING_REVIEW", photographId: "p1" });
    expect(await svc.confirmFamilyMemory("A", m.id)).toMatchObject({ provenance: "FAMILY_CONFIRMED", reviewStatus: "CONFIRMED" });
    expect(await svc.listVersions("A", m.id)).toHaveLength(1);
  });

  it("validates text length 1-5000 and creates nothing on failure", async () => {
    for (const bad of ["", "   ", "x".repeat(5001)]) {
      await expect(svc.addFamilyMemory("A", "memA", bad)).rejects.toBeInstanceOf(ValidationError);
      await expect(svc.editSuggestion("A", "s1", bad)).rejects.toBeInstanceOf(ValidationError);
    }
    expect((await repo.getSuggestion("s1"))!.reviewStatus).toBe("PENDING_REVIEW");
    await expect(svc.addFamilyMemory("A", "memA", "x".repeat(5000))).resolves.toBeDefined();
  });

  it("returns NotFound for other users' or missing records and changes nothing", async () => {
    const own = await svc.addFamilyMemory("A", "memA", "mine");
    await expect(svc.confirmSuggestion("B", "s1")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.editSuggestion("B", "s1", "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.rejectSuggestion("B", "s1")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.restoreSuggestion("B", "s1")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.confirmFamilyMemory("B", own.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.addFamilyMemory("B", "memA", "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.addFamilyMemory("A", "memA", "x", "pB")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.confirmSuggestion("A", "missing")).rejects.toBeInstanceOf(NotFoundError);
    expect(await repo.getMemory(own.id)).toMatchObject({ provenance: "FAMILY_PROVIDED", reviewStatus: "PENDING_REVIEW" });
    expect((await repo.getSuggestion("s1"))!.reviewStatus).toBe("PENDING_REVIEW");
  });

  it("leaves family memories untouched when new AI suggestions are added (reanalysis)", async () => {
    const m = await svc.addFamilyMemory("A", "memA", "mine");
    repo.addSuggestion({ id: "s2", photographId: "p1", memorialId: "memA", text: "New AI item" });
    await svc.confirmSuggestion("A", "s2");
    expect(await repo.getMemory(m.id)).toEqual(m);
  });
});
