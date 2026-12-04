import { describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "../shared/errors";
import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import { InMemoryStorage } from "../storage/types";
import { InMemoryMediaRepository } from "./repository";
import { createMediaService } from "./service";

// Fills gaps left by service.test.ts (Requirements 5.1, 5.2, 5.5, 5.7, 5.8, 5.12).
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
const NOW = 1_700_000_000_000;

function setup() {
  const ownership = new InMemoryOwnershipRepository();
  ownership.addAltar({ id: "a1", ownerId: "u1" });
  ownership.addMemorial({ id: "m1", altarId: "a1" });
  const repo = new InMemoryMediaRepository();
  const storage = new InMemoryStorage();
  let n = 0;
  const service = createMediaService({ repo, ownership, storage, newId: () => `p${++n}`, now: () => NOW });
  const origInsert = repo.insertPhotograph.bind(repo);
  repo.insertPhotograph = async (p) => {
    ownership.addRecord("photograph", p.id, p.memorialId);
    return origInsert(p);
  };
  return { service, repo, storage };
}

describe("media service gaps", () => {
  it("reports upload and download expiry at most 300s / 900s after issuance", async () => {
    const { service, storage } = setup();
    const up = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    expect(up.expiresAt.getTime() - NOW).toBeLessThanOrEqual(300_000);
    expect(up.expiresAt.getTime()).toBeGreaterThan(NOW);
    storage.objects.set(`photographs/m1/${up.photographId}.jpg`, JPEG);
    await service.completeUpload("u1", up.photographId);
    const down = await service.createDownloadUrl("u1", up.photographId);
    expect(down.expiresAt.getTime() - NOW).toBeLessThanOrEqual(900_000);
    expect(down.expiresAt.getTime()).toBeGreaterThan(NOW);
  });

  it("issues no URL and stores nothing for a non-owned or unknown memorial", async () => {
    const { service, repo, storage } = setup();
    await expect(service.createUploadUrl("u2", "m1", { mime: "image/jpeg", size: 100 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.createUploadUrl("u1", "missing", { mime: "image/jpeg", size: 100 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(storage.presigned).toHaveLength(0);
    expect(repo.photographs.size).toBe(0);
  });

  it("checks ownership before validating input", async () => {
    const { service } = setup();
    await expect(service.createUploadUrl("u2", "m1", { mime: "image/gif", size: 0 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("refuses oversize and zero-size declarations without issuing a URL", async () => {
    const { service, storage } = setup();
    for (const size of [0, 10_485_761]) {
      await expect(service.createUploadUrl("u1", "m1", { mime: "image/png", size })).rejects.toBeInstanceOf(
        ValidationError,
      );
    }
    expect(storage.presigned).toHaveLength(0);
  });

  it("refuses download and completion for a non-owner without issuing a URL or changing state", async () => {
    const { service, repo, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
    await expect(service.completeUpload("u2", photographId)).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.photographs.get(photographId)?.status).toBe("Uploading");
    expect(repo.jobs).toHaveLength(0);
    await service.completeUpload("u1", photographId);
    const before = storage.presigned.length;
    await expect(service.createDownloadUrl("u2", photographId)).rejects.toBeInstanceOf(NotFoundError);
    expect(storage.presigned).toHaveLength(before);
  });

  it("refuses a download URL for a photograph that is not Available", async () => {
    const { service, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    const before = storage.presigned.length;
    await expect(service.createDownloadUrl("u1", photographId)).rejects.toBeInstanceOf(NotFoundError);
    expect(storage.presigned).toHaveLength(before);
  });

  it("rejects a missing object, bad signature, and wrong size with no job and a named check", async () => {
    const { service, repo, storage } = setup();
    const missing = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    const garbage = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    const garbageKey = `photographs/m1/${garbage.photographId}.jpg`;
    storage.objects.set(garbageKey, new Uint8Array(20).fill(7));

    const r1 = await service.completeUpload("u1", missing.photographId);
    const r2 = await service.completeUpload("u1", garbage.photographId);
    for (const r of [r1, r2]) {
      expect(r.status).toBe("Rejected");
      expect((r as { reason: string }).reason).toBeTruthy();
    }
    expect(storage.objects.has(garbageKey)).toBe(false);
    expect(repo.photographs.get(missing.photographId)?.status).toBe("Rejected");
    expect(repo.photographs.get(garbage.photographId)?.status).toBe("Rejected");
    expect(repo.jobs).toHaveLength(0);
  });

  it("does not create a job or re-validate when a rejected photograph is completed again", async () => {
    const { service, repo, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    const first = await service.completeUpload("u1", photographId);
    // A valid file appearing afterwards must not resurrect a Rejected photograph.
    storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
    const second = await service.completeUpload("u1", photographId);
    expect(second).toEqual(first);
    expect(repo.jobs).toHaveLength(0);
  });

  it("creates exactly one job per Available photograph across several photographs", async () => {
    const { service, repo, storage } = setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
      storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
      ids.push(photographId);
    }
    for (const id of ids) {
      await service.completeUpload("u1", id);
      await service.completeUpload("u1", id);
    }
    expect(repo.jobs).toHaveLength(3);
    expect(repo.jobs.map((j) => j.photographId).sort()).toEqual([...ids].sort());
  });
});
