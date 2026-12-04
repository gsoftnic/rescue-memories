import { beforeEach, describe, expect, it } from "vitest";

import { NotFoundError } from "../shared/errors";
import { InMemoryStorage } from "../storage/types";
import { InMemoryDeletionRepository } from "./repository-memory";
import {
  createDeletionService,
  DeletionFailedError,
  isDeletionIncomplete,
  MEDIA_DELETION_MAX_RETRIES,
  MEDIA_DELETION_RETRY_INTERVAL_MS,
  processMediaDeletionRetries,
} from "./service";

/** Storage whose deletes fail for chosen keys (or all) to simulate S3 outages. */
class FlakyStorage extends InMemoryStorage {
  failAll = false;
  failKeys = new Set<string>();
  async deleteObject(key: string) {
    if (this.failAll || this.failKeys.has(key)) throw new Error("S3 down");
    await super.deleteObject(key);
  }
}

let repo: InMemoryDeletionRepository;
let storage: FlakyStorage;

function seed() {
  repo = new InMemoryDeletionRepository();
  storage = new FlakyStorage();
  repo.addUser("u1");
  repo.addUser("u2");
  repo.addAltar({ id: "a1", ownerId: "u1" });
  repo.addAltar({ id: "a2", ownerId: "u2" });
  repo.addMemorial({ id: "m1", altarId: "a1" });
  repo.addMemorial({ id: "m2", altarId: "a1" });
  repo.addMemorial({ id: "m3", altarId: "a2" });
  const photos: Array<[string, string]> = [
    ["p1", "m1"],
    ["p2", "m2"],
    ["p3", "m3"],
  ];
  for (const [id, memorialId] of photos) {
    repo.addPhotograph({ id, memorialId, storageKey: `key-${id}` });
    storage.objects.set(`key-${id}`, new Uint8Array([1]));
  }
  repo.addJob({ id: "j1", photographId: "p1", status: "PENDING" });
  repo.addSuggestion({ id: "s1", photographId: "p1" });
  repo.addQuestion({ id: "q1", photographId: "p2" });
  repo.addMemory({ id: "mem1", memorialId: "m1", photographId: "p1", confirmed: true });
}

beforeEach(seed);

const svc = () => createDeletionService({ repo, storage });

describe("deleteAltar", () => {
  it("leaves zero rows and zero objects for the altar, and keeps other altars", async () => {
    await svc().deleteAltar("u1", "a1");
    expect(repo.altars.has("a1")).toBe(false);
    expect(repo.memorials.has("m1") || repo.memorials.has("m2")).toBe(false);
    expect(repo.photographs.has("p1") || repo.photographs.has("p2")).toBe(false);
    expect(repo.memories.size).toBe(0);
    expect(repo.jobs.size).toBe(0);
    expect(repo.suggestions.size).toBe(0);
    expect(repo.questions.size).toBe(0);
    expect(repo.cancelledJobIds).toEqual(["j1"]);
    expect([...storage.objects.keys()]).toEqual(["key-p3"]);
    expect(repo.altars.has("a2")).toBe(true);
    expect(repo.retries.size).toBe(0);
  });

  it("retains all data and records a retry when S3 fails", async () => {
    storage.failKeys.add("key-p2");
    await expect(svc().deleteAltar("u1", "a1")).rejects.toBeInstanceOf(DeletionFailedError);
    expect(repo.altars.has("a1")).toBe(true);
    expect(repo.photographs.size).toBe(3);
    expect(repo.jobs.size).toBe(1);
    const retries = [...repo.retries.values()];
    expect(retries).toHaveLength(1);
    expect(retries[0]).toMatchObject({ storageKey: "key-p2", altarId: "a1", attempts: 0 });
  });

  it("retains data when the database transaction fails", async () => {
    repo.failRecordDeletion = true;
    await expect(svc().deleteAltar("u1", "a1")).rejects.toBeInstanceOf(DeletionFailedError);
    expect(repo.altars.has("a1")).toBe(true);
    expect(repo.photographs.size).toBe(3);
  });

  it("hides altars owned by someone else", async () => {
    await expect(svc().deleteAltar("u2", "a1")).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.altars.has("a1")).toBe(true);
    expect(storage.objects.size).toBe(3);
  });

  it("can be repeated after a failure without duplicating retry records", async () => {
    storage.failAll = true;
    await expect(svc().deleteAltar("u1", "a1")).rejects.toBeInstanceOf(DeletionFailedError);
    await expect(svc().deleteAltar("u1", "a1")).rejects.toBeInstanceOf(DeletionFailedError);
    expect(repo.retries.size).toBe(2);
    storage.failAll = false;
    await svc().deleteAltar("u1", "a1");
    expect(repo.altars.has("a1")).toBe(false);
  });
});

describe("deleteMemorial", () => {
  it("removes the memorial's rows and objects only", async () => {
    await svc().deleteMemorial("u1", "m1");
    expect(repo.memorials.has("m1")).toBe(false);
    expect(repo.photographs.has("p1")).toBe(false);
    expect(repo.memories.size).toBe(0);
    expect(storage.objects.has("key-p1")).toBe(false);
    expect(storage.objects.has("key-p2")).toBe(true);
    expect(repo.memorials.has("m2")).toBe(true);
  });
});

describe("deletePhotograph", () => {
  it("asks for a keep/delete decision when a confirmed Memory exists, changing nothing", async () => {
    const result = await svc().deletePhotograph("u1", "p1");
    expect(result).toEqual({ status: "decision_required", confirmedMemoryCount: 1 });
    expect(repo.photographs.has("p1")).toBe(true);
    expect(storage.objects.has("key-p1")).toBe(true);
  });

  it("keeps the confirmed Memory with its source cleared when keepOrphanedMemory is true", async () => {
    const result = await svc().deletePhotograph("u1", "p1", { keepOrphanedMemory: true });
    expect(result).toEqual({ status: "deleted" });
    expect(repo.photographs.has("p1")).toBe(false);
    expect(storage.objects.has("key-p1")).toBe(false);
    expect(repo.memories.get("mem1")?.photographId).toBeNull();
    expect(repo.jobs.size).toBe(0);
    expect(repo.suggestions.size).toBe(0);
  });

  it("deletes the confirmed Memory when keepOrphanedMemory is false", async () => {
    await svc().deletePhotograph("u1", "p1", { keepOrphanedMemory: false });
    expect(repo.memories.has("mem1")).toBe(false);
    expect(repo.photographs.has("p1")).toBe(false);
  });

  it("deletes directly when there is no confirmed Memory", async () => {
    const result = await svc().deletePhotograph("u1", "p2");
    expect(result).toEqual({ status: "deleted" });
    expect(repo.photographs.has("p2")).toBe(false);
    expect(repo.questions.size).toBe(0);
  });

  it("retains the photograph and records a retry on S3 failure", async () => {
    storage.failAll = true;
    await expect(svc().deletePhotograph("u1", "p2")).rejects.toBeInstanceOf(DeletionFailedError);
    expect(repo.photographs.has("p2")).toBe(true);
    expect([...repo.retries.values()].map((r) => r.storageKey)).toEqual(["key-p2"]);
  });
});

describe("deleteAccount", () => {
  it("removes the user, altar, rows and objects, leaving other users intact", async () => {
    await svc().deleteAccount("u1");
    expect(repo.users.has("u1")).toBe(false);
    expect(repo.altars.has("a1")).toBe(false);
    expect(repo.memorials.size).toBe(1);
    expect(repo.photographs.size).toBe(1);
    expect(repo.memories.size).toBe(0);
    expect(repo.jobs.size).toBe(0);
    expect(repo.suggestions.size).toBe(0);
    expect([...storage.objects.keys()]).toEqual(["key-p3"]);
    expect(repo.users.has("u2")).toBe(true);
  });

  it("retains the account on S3 failure and records retries", async () => {
    storage.failAll = true;
    await expect(svc().deleteAccount("u1")).rejects.toBeInstanceOf(DeletionFailedError);
    expect(repo.users.has("u1")).toBe(true);
    expect(repo.altars.has("a1")).toBe(true);
    expect(repo.retries.size).toBe(2);
  });

  it("deletes a user who has no altar", async () => {
    repo.addUser("u3");
    await svc().deleteAccount("u3");
    expect(repo.users.has("u3")).toBe(false);
  });
});

describe("processMediaDeletionRetries", () => {
  const T0 = new Date("2025-01-01T00:00:00Z");
  const at = (ms: number) => new Date(T0.getTime() + ms);

  async function failOnce() {
    storage.failAll = true;
    await expect(svc().deleteAltar("u1", "a1")).rejects.toBeInstanceOf(DeletionFailedError);
    // Align createdAt to a known time.
    for (const r of repo.retries.values()) r.createdAt = T0;
  }

  it("does not retry before 60 s have passed", async () => {
    await failOnce();
    storage.failAll = false;
    const res = await processMediaDeletionRetries(at(MEDIA_DELETION_RETRY_INTERVAL_MS - 1), { repo, storage });
    expect(res).toEqual({ deleted: 0, failed: 0, incomplete: 0 });
    expect(repo.retries.size).toBe(2);
  });

  it("deletes the object and removes the record once S3 recovers", async () => {
    await failOnce();
    storage.failAll = false;
    storage.objects.set("key-p1", new Uint8Array([1]));
    const res = await processMediaDeletionRetries(at(MEDIA_DELETION_RETRY_INTERVAL_MS), { repo, storage });
    expect(res.deleted).toBe(2);
    expect(repo.retries.size).toBe(0);
    expect(storage.objects.has("key-p1")).toBe(false);
  });

  it("spaces failed retries 60 s apart and stops after 5 attempts, leaving them incomplete", async () => {
    await failOnce();
    let now = MEDIA_DELETION_RETRY_INTERVAL_MS;
    for (let attempt = 1; attempt <= MEDIA_DELETION_MAX_RETRIES; attempt++) {
      // Too early: nothing is attempted.
      if (attempt > 1) {
        const early = await processMediaDeletionRetries(at(now - 1), { repo, storage });
        expect(early).toEqual({ deleted: 0, failed: 0, incomplete: 0 });
      }
      const res = await processMediaDeletionRetries(at(now), { repo, storage });
      const last = attempt === MEDIA_DELETION_MAX_RETRIES;
      expect(res).toEqual({ deleted: 0, failed: last ? 0 : 2, incomplete: last ? 2 : 0 });
      for (const r of repo.retries.values()) expect(r.attempts).toBe(attempt);
      now += MEDIA_DELETION_RETRY_INTERVAL_MS;
    }

    // No further attempts, even long after, and even if S3 recovers.
    storage.failAll = false;
    const after = await processMediaDeletionRetries(at(now + 10 * 60_000), { repo, storage });
    expect(after).toEqual({ deleted: 0, failed: 0, incomplete: 0 });
    const remaining = await repo.listMediaDeletionFailures("a1");
    expect(remaining).toHaveLength(2);
    expect(remaining.every(isDeletionIncomplete)).toBe(true);
  });

  it("isDeletionIncomplete is false below the cap and true at it", () => {
    expect(isDeletionIncomplete({ attempts: 0 })).toBe(false);
    expect(isDeletionIncomplete({ attempts: MEDIA_DELETION_MAX_RETRIES - 1 })).toBe(false);
    expect(isDeletionIncomplete({ attempts: MEDIA_DELETION_MAX_RETRIES })).toBe(true);
  });
});
