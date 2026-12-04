import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { retryJob } from "../ai-processing/jobs";
import { InMemoryJobRepository } from "../ai-processing/job-repository-memory";
import { createAltarService, type Altar, type AltarRepository } from "../altars/service";
import { InMemoryMediaRepository } from "../media/repository";
import { createMediaService } from "../media/service";
import { InMemoryMemoryRepository } from "../memories/memory-repository";
import { createMemoryService } from "../memories/service";
import { InMemoryMemorialRepository } from "../memorials/memory-repository";
import { createMemorialService } from "../memorials/service";
import { InMemoryQuestionRepository } from "../questions/question-repository";
import { createQuestionService } from "../questions/service";
import { InMemoryStorage } from "../storage/types";
import { NOT_FOUND_BODY, NotFoundError, toHttpResponse } from "./errors";
import { InMemoryOwnershipRepository } from "./repositories/memory";

// Feature: rescue-memories-mvp, Property 10: Cross-user access is always denied identically
// **Validates: Requirements 13.1, 13.3, 18.9**

type Op = (text: string, valid: boolean) => Promise<unknown>;

interface Scenario {
  /** Operations user A attempts against user B's record. */
  ops: Op[];
  /** Serialized stored state of B's record(s). */
  snapshot: () => Promise<string>;
}

type Kind = "altar" | "memorial" | "photograph" | "memory" | "suggestion" | "question" | "job";

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);

const ser = (v: unknown) => JSON.stringify(v);

function altarRepo(): AltarRepository {
  const altars = new Map<string, Altar>();
  return {
    async findAltar(id) {
      const a = altars.get(id);
      return a ? { id: a.id, ownerId: a.ownerId } : null;
    },
    async findByOwner(ownerId) {
      const a = [...altars.values()].find((x) => x.ownerId === ownerId);
      return a ? { ...a } : null;
    },
    async insert(ownerId, name) {
      const now = new Date(0);
      const a: Altar = { id: `altar-${ownerId}`, ownerId, name, createdAt: now, updatedAt: now };
      altars.set(a.id, a);
      return { ...a };
    },
    async updateName(id, name) {
      const a = { ...altars.get(id)!, name, updatedAt: new Date() };
      altars.set(id, a);
      return { ...a };
    },
  };
}

async function buildScenario(kind: Kind, a: string, b: string): Promise<Scenario> {
  const altarA = `altar-${a}`;
  const altarB = `altar-${b}`;
  const memA = `memorial-${a}`;
  const memB = `memorial-${b}`;
  const seedOwnership = (repo: InMemoryOwnershipRepository) => {
    repo.addAltar({ id: altarA, ownerId: a });
    repo.addAltar({ id: altarB, ownerId: b });
    repo.addMemorial({ id: memA, altarId: altarA });
    repo.addMemorial({ id: memB, altarId: altarB });
  };

  switch (kind) {
    case "altar": {
      const repo = altarRepo();
      const svc = createAltarService(repo);
      await svc.createAltar(a, "Altar of A");
      const created = await svc.createAltar(b, "Altar of B");
      return {
        ops: [(text) => svc.renameAltar(a, created.id, text)],
        snapshot: async () => ser(await repo.findByOwner(b)),
      };
    }
    case "memorial": {
      const repo = new InMemoryMemorialRepository();
      seedOwnership(repo);
      const svc = createMemorialService({ repo });
      const stored = await repo.insertMemorial(altarB, { name: "B memorial", birthDate: null, deathDate: null });
      repo.addRecord("photograph", "photo-b", stored.id);
      return {
        ops: [
          () => svc.getMemorial(a, stored.id),
          (text) => svc.updateMemorial(a, stored.id, { name: text }),
          () => svc.setPortrait(a, stored.id, "photo-b"),
          (text) => svc.createMemorial(a, altarB, { name: text }),
        ],
        snapshot: async () => ser(await repo.getMemorial(stored.id)),
      };
    }
    case "photograph": {
      const repo = new InMemoryMediaRepository();
      const ownership = new InMemoryOwnershipRepository();
      seedOwnership(ownership);
      const storage = new InMemoryStorage();
      let n = 0;
      const svc = createMediaService({ repo, ownership, storage, newId: () => `photo-${++n}` });
      const { photographId } = await svc.createUploadUrl(b, memB, { mime: "image/jpeg", size: JPEG_BYTES.length });
      ownership.addRecord("photograph", photographId, memB);
      storage.objects.set(`photographs/${memB}/${photographId}.jpg`, JPEG_BYTES);
      return {
        ops: [
          (text, valid) =>
            svc.createUploadUrl(
              a,
              memB,
              valid ? { mime: "image/png", size: 100, fileName: "x.png" } : { mime: text, size: -1 },
            ),
          () => svc.completeUpload(a, photographId),
          () => svc.createDownloadUrl(a, photographId),
        ],
        snapshot: async () =>
          ser({
            photographs: [...repo.photographs.values()],
            jobs: repo.jobs,
            objects: [...storage.objects.entries()].map(([k, v]) => [k, Array.from(v)]),
          }),
      };
    }
    case "memory":
    case "suggestion": {
      const repo = new InMemoryMemoryRepository();
      seedOwnership(repo);
      const svc = createMemoryService({ repo });
      repo.addSuggestion({ id: "sug-b", photographId: "photo-b", memorialId: memB, text: "A suggestion" });
      const memory = await svc.addFamilyMemory(b, memB, "A family memory", "photo-b");
      const snapshot = async () =>
        ser({
          suggestion: await repo.getSuggestion("sug-b"),
          memory: await repo.getMemory(memory.id),
          versions: await repo.listVersions(memory.id),
        });
      if (kind === "suggestion") {
        return {
          ops: [
            () => svc.confirmSuggestion(a, "sug-b"),
            (text) => svc.editSuggestion(a, "sug-b", text),
            () => svc.rejectSuggestion(a, "sug-b"),
            () => svc.restoreSuggestion(a, "sug-b"),
          ],
          snapshot,
        };
      }
      return {
        ops: [
          () => svc.confirmEdited(a, memory.id),
          () => svc.confirmFamilyMemory(a, memory.id),
          () => svc.listVersions(a, memory.id),
          (text) => svc.addFamilyMemory(a, memB, text),
          (text) => svc.addFamilyMemory(a, memB, text, "photo-b"),
        ],
        snapshot,
      };
    }
    case "question": {
      const repo = new InMemoryQuestionRepository();
      seedOwnership(repo);
      const svc = createQuestionService({ repo });
      repo.addQuestion({ id: "q-b", memorialId: memB, photographId: "photo-b" });
      return {
        ops: [(text) => svc.answerQuestion(a, "q-b", text), () => svc.skipQuestion(a, "q-b")],
        snapshot: async () =>
          ser({ question: await repo.getQuestion("q-b"), answers: await repo.listMemoriesForQuestion("q-b") }),
      };
    }
    case "job": {
      const repo = new InMemoryJobRepository();
      seedOwnership(repo);
      repo.addPhotograph("photo-b", memB);
      const job = (await repo.insertJob("photo-b"))!;
      await repo.transitionJob(job.id, ["PENDING"], { status: "FAILED", errorMessage: "boom", retryCount: 3 });
      return {
        ops: [() => retryJob(a, job.id, { repo })],
        snapshot: async () => ser(await repo.findJob(job.id)),
      };
    }
  }
}

async function denial(fn: () => Promise<unknown>): Promise<{ status: number; body: string }> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(NotFoundError);
    const res = toHttpResponse(e);
    return { status: res.status, body: await res.text() };
  }
  throw new Error("expected NotFoundError, but the call succeeded");
}

const kinds: Kind[] = ["altar", "memorial", "photograph", "memory", "suggestion", "question", "job"];
const userId = fc.stringMatching(/^[a-z0-9]{1,12}$/);
const validText = fc.stringMatching(/^[A-Za-z]{1,30}$/);
const invalidText = fc.constantFrom("", "   ", "\n\t", "x".repeat(6000), "not/a/mime");

describe("Property 10: cross-user access is always denied identically", () => {
  it("denies user A with an identical 404 and leaves B's record unchanged, for valid and invalid payloads", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(userId, userId).filter(([a, b]) => a !== b),
        fc.constantFrom(...kinds),
        fc.nat(),
        validText,
        invalidText,
        fc.boolean(),
        async ([a, b], kind, opSeed, good, bad, validFirst) => {
          const scenario = await buildScenario(kind, a, b);
          const op = scenario.ops[opSeed % scenario.ops.length];
          const before = await scenario.snapshot();

          const attempts: Array<[string, boolean]> = validFirst
            ? [[good, true], [bad, false]]
            : [[bad, false], [good, true]];
          const responses = [];
          for (const [text, valid] of attempts) {
            responses.push(await denial(() => op(text, valid)));
            expect(await scenario.snapshot()).toBe(before);
          }

          const expected = { status: 404, body: JSON.stringify(NOT_FOUND_BODY) };
          expect(responses[0]).toEqual(expected);
          expect(responses[1]).toEqual(responses[0]);
        },
      ),
      { numRuns: 100 },
    );
  });
});
