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

// Feature: rescue-memories-mvp, Property 11: Non-owned and nonexistent records return identical responses
// **Validates: Requirements 3.7, 13.2**

type Kind = "altarRename" | "memorialGet" | "mediaDownload" | "memoryConfirm" | "questionAnswer" | "retryJob";

interface Scenario {
  /** Id of a record that exists but belongs to user B. */
  realId: string;
  /** Runs the operation as user A against the given record id. */
  call: (id: string) => Promise<unknown>;
}

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);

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

async function buildScenario(kind: Kind, a: string, b: string, text: string): Promise<Scenario> {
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
    case "altarRename": {
      const svc = createAltarService(altarRepo());
      await svc.createAltar(a, "Altar of A");
      const created = await svc.createAltar(b, "Altar of B");
      return { realId: created.id, call: (id) => svc.renameAltar(a, id, text) };
    }
    case "memorialGet": {
      const repo = new InMemoryMemorialRepository();
      seedOwnership(repo);
      const svc = createMemorialService({ repo });
      const stored = await repo.insertMemorial(altarB, { name: "B memorial", birthDate: null, deathDate: null });
      return { realId: stored.id, call: (id) => svc.getMemorial(a, id) };
    }
    case "mediaDownload": {
      const repo = new InMemoryMediaRepository();
      const ownership = new InMemoryOwnershipRepository();
      seedOwnership(ownership);
      const storage = new InMemoryStorage();
      let n = 0;
      const svc = createMediaService({ repo, ownership, storage, newId: () => `photo-${++n}` });
      const { photographId } = await svc.createUploadUrl(b, memB, { mime: "image/jpeg", size: JPEG_BYTES.length });
      ownership.addRecord("photograph", photographId, memB);
      storage.objects.set(`photographs/${memB}/${photographId}.jpg`, JPEG_BYTES);
      return { realId: photographId, call: (id) => svc.createDownloadUrl(a, id) };
    }
    case "memoryConfirm": {
      const repo = new InMemoryMemoryRepository();
      seedOwnership(repo);
      const svc = createMemoryService({ repo });
      repo.addSuggestion({ id: "sug-b", photographId: "photo-b", memorialId: memB, text: "A suggestion" });
      return { realId: "sug-b", call: (id) => svc.confirmSuggestion(a, id) };
    }
    case "questionAnswer": {
      const repo = new InMemoryQuestionRepository();
      seedOwnership(repo);
      const svc = createQuestionService({ repo });
      repo.addQuestion({ id: "q-b", memorialId: memB, photographId: "photo-b" });
      return { realId: "q-b", call: (id) => svc.answerQuestion(a, id, text) };
    }
    case "retryJob": {
      const repo = new InMemoryJobRepository();
      seedOwnership(repo);
      repo.addPhotograph("photo-b", memB);
      const job = (await repo.insertJob("photo-b"))!;
      await repo.transitionJob(job.id, ["PENDING"], { status: "FAILED", errorMessage: "boom", retryCount: 3 });
      return { realId: job.id, call: (id) => retryJob(a, id, { repo }) };
    }
  }
}

async function denial(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(NotFoundError);
    const res = toHttpResponse(e);
    return {
      status: res.status,
      headers: [...res.headers.entries()].sort(([x], [y]) => x.localeCompare(y)),
      body: await res.text(),
    };
  }
  throw new Error("expected NotFoundError, but the call succeeded");
}

const kinds: Kind[] = [
  "altarRename",
  "memorialGet",
  "mediaDownload",
  "memoryConfirm",
  "questionAnswer",
  "retryJob",
];
const userId = fc.stringMatching(/^[a-z0-9]{1,12}$/);
const missingId = fc.stringMatching(/^[a-z0-9-]{1,24}$/).map((s) => `missing-${s}`);
const text = fc.stringMatching(/^[A-Za-z]{1,30}$/);

describe("Property 11: non-owned and nonexistent records return identical responses", () => {
  it("returns the same status, headers and body whether the id is another user's or does not exist", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.tuple(userId, userId).filter(([a, b]) => a !== b),
        fc.constantFrom(...kinds),
        missingId,
        text,
        async ([a, b], kind, missing, payload) => {
          const scenario = await buildScenario(kind, a, b, payload);
          const nonOwned = await denial(() => scenario.call(scenario.realId));
          const nonexistent = await denial(() => scenario.call(missing));

          expect(nonexistent).toEqual(nonOwned);
          expect(nonOwned.status).toBe(404);
          expect(nonOwned.body).toBe(JSON.stringify(NOT_FOUND_BODY));
        },
      ),
      { numRuns: 100 },
    );
  });
});
