import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import { InMemoryStorage } from "../storage/types";
import { InMemoryMediaRepository } from "./repository";
import { createMediaService } from "./service";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

function setup() {
  const ownership = new InMemoryOwnershipRepository();
  ownership.addAltar({ id: "a1", ownerId: "u1" });
  ownership.addMemorial({ id: "m1", altarId: "a1" });
  const repo = new InMemoryMediaRepository();
  const storage = new InMemoryStorage();
  let n = 0;
  const service = createMediaService({ repo, ownership, storage, newId: () => `p${++n}` });
  const origInsert = repo.insertPhotograph.bind(repo);
  repo.insertPhotograph = async (p) => {
    ownership.addRecord("photograph", p.id, p.memorialId);
    return origInsert(p);
  };
  return { service, repo, storage };
}

describe("media service", () => {
  it("issues upload URLs with TTL <= 300s and refuses non-owned memorials", async () => {
    const { service, storage } = setup();
    await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    expect(storage.presigned[0].expiresInSeconds).toBeLessThanOrEqual(300);
    await expect(service.createUploadUrl("u2", "m1", { mime: "image/jpeg", size: 100 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.createUploadUrl("u1", "m1", { mime: "image/gif", size: 100 })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("marks a valid upload Available and creates exactly one job", async () => {
    const { service, repo, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
    expect(await service.completeUpload("u1", photographId)).toEqual({ status: "Available" });
    await service.completeUpload("u1", photographId);
    expect(repo.jobs).toHaveLength(1);
  });

  it("rejects a disguised upload, deletes the object, and creates no job", async () => {
    const { service, repo, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    const key = `photographs/m1/${photographId}.jpg`;
    storage.objects.set(key, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
    expect(await service.completeUpload("u1", photographId)).toEqual({ status: "Rejected", reason: "agreement" });
    expect(storage.objects.has(key)).toBe(false);
    expect(repo.jobs).toHaveLength(0);
  });

  it("raises ConflictError when an active job already exists", async () => {
    const { service, repo, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
    repo.jobs.push({ photographId, status: "PENDING" });
    await expect(service.completeUpload("u1", photographId)).rejects.toBeInstanceOf(ConflictError);
  });

  it("issues download URLs with TTL <= 900s only to the owner", async () => {
    const { service, storage } = setup();
    const { photographId } = await service.createUploadUrl("u1", "m1", { mime: "image/jpeg", size: 100 });
    storage.objects.set(`photographs/m1/${photographId}.jpg`, JPEG);
    await service.completeUpload("u1", photographId);
    await service.createDownloadUrl("u1", photographId);
    expect(storage.presigned.at(-1)?.expiresInSeconds).toBeLessThanOrEqual(900);
    await expect(service.createDownloadUrl("u2", photographId)).rejects.toBeInstanceOf(NotFoundError);
  });
});
