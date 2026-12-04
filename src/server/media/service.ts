import { randomUUID } from "node:crypto";
import { NotFoundError, ValidationError } from "../shared/errors";
import { requireOwnedMemorial, requireOwnedRecord } from "../shared/ownership";
import type { OwnershipRepository } from "../shared/repositories/types";
import type { StorageClient } from "../storage/types";
import { MAX_UPLOAD_BYTES, validateUpload, type UploadCheck } from "./upload-validator";

export const UPLOAD_URL_TTL_SECONDS = 300;
export const DOWNLOAD_URL_TTL_SECONDS = 900;
/** Enough bytes for every signature in the sniffing table (WebP needs 12). */
const SNIFF_BYTES = 16;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

export type UploadStatusName = "Uploading" | "Available" | "Rejected";

export interface PhotographRecord {
  id: string;
  memorialId: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  status: UploadStatusName;
  rejectedReason: string | null;
}

export interface MediaRepository {
  insertPhotograph(p: {
    id: string;
    memorialId: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<PhotographRecord>;
  findPhotograph(id: string): Promise<PhotographRecord | null>;
  /** Moves an Uploading photograph to Rejected. Returns false if it was no longer Uploading. */
  markRejected(id: string, reason: string, sizeBytes: number): Promise<boolean>;
  /**
   * Atomically moves an Uploading photograph to Available and creates one Pending job.
   * Throws ConflictError (and changes nothing) if a Pending/Processing job already exists.
   * Returns false if the photograph was no longer Uploading.
   */
  markAvailableAndEnqueue(id: string, sizeBytes: number): Promise<boolean>;
}

export interface MediaServiceDeps {
  repo: MediaRepository;
  ownership: OwnershipRepository;
  storage: StorageClient;
  newId?: () => string;
  now?: () => number;
}

export type CompleteUploadResult =
  | { status: "Available" }
  | { status: "Rejected"; reason: UploadCheck | string };

function extensionOf(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i < 0 ? "" : fileName.slice(i + 1).trim().toLowerCase();
}

export function createMediaService(deps: MediaServiceDeps) {
  const { repo, ownership, storage } = deps;
  const newId = deps.newId ?? randomUUID;
  const now = deps.now ?? Date.now;

  /**
   * Ownership is checked first. The allow-list check follows, before any URL is issued.
   * Each photograph gets a fresh key, so an existing Original_Media key is never reused.
   */
  async function createUploadUrl(
    userId: string,
    memorialId: string,
    input: { mime: string; size: number; fileName?: string },
  ): Promise<{ url: string; photographId: string; expiresAt: Date }> {
    await requireOwnedMemorial(ownership, userId, memorialId);

    const mime = typeof input?.mime === "string" ? input.mime.trim().toLowerCase() : "";
    const defaultExt = ALLOWED_MIME_TO_EXT[mime];
    if (!defaultExt) throw new ValidationError("mime", "Only JPEG, PNG, or WebP images are accepted.");
    const size = input.size;
    if (!Number.isInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
      throw new ValidationError("size", "Images must be larger than 0 bytes and at most 10 MB.");
    }
    const extension = typeof input.fileName === "string" ? extensionOf(input.fileName) : defaultExt;
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      throw new ValidationError("extension", "Only .jpg, .jpeg, .png, or .webp files are accepted.");
    }

    const photographId = newId();
    const storageKey = `photographs/${memorialId}/${photographId}.${extension}`;
    const url = await storage.createPresignedPut({
      key: storageKey,
      contentType: mime,
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
    });
    await repo.insertPhotograph({ id: photographId, memorialId, storageKey, mimeType: mime, sizeBytes: size });
    return { url, photographId, expiresAt: new Date(now() + UPLOAD_URL_TTL_SECONDS * 1000) };
  }

  async function completeUpload(userId: string, photographId: string): Promise<CompleteUploadResult> {
    await requireOwnedRecord(ownership, userId, "photograph", photographId);
    const photo = await repo.findPhotograph(photographId);
    if (!photo) throw new NotFoundError();

    // Idempotent: a finished photograph is never re-validated or re-queued.
    if (photo.status === "Available") return { status: "Available" };
    if (photo.status === "Rejected") return { status: "Rejected", reason: photo.rejectedReason ?? "unknown" };

    const head = await storage.headObject(photo.storageKey);
    const actualSize = head?.size ?? 0;
    const bytes = head ? await storage.getFirstBytes(photo.storageKey, SNIFF_BYTES) : new Uint8Array(0);
    const result = validateUpload({
      size: actualSize,
      declaredMime: photo.mimeType,
      extension: extensionOf(photo.storageKey),
      bytes,
    });

    if (!result.ok) {
      // Remove the object first; if deletion fails the photograph stays Uploading and can be retried.
      if (head) await storage.deleteObject(photo.storageKey);
      await repo.markRejected(photo.id, result.failedCheck, actualSize);
      return { status: "Rejected", reason: result.failedCheck };
    }

    await repo.markAvailableAndEnqueue(photo.id, actualSize);
    return { status: "Available" };
  }

  async function createDownloadUrl(userId: string, photographId: string): Promise<{ url: string; expiresAt: Date }> {
    await requireOwnedRecord(ownership, userId, "photograph", photographId);
    const photo = await repo.findPhotograph(photographId);
    if (!photo || photo.status !== "Available") throw new NotFoundError();
    const url = await storage.createPresignedGet({
      key: photo.storageKey,
      expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
    });
    return { url, expiresAt: new Date(now() + DOWNLOAD_URL_TTL_SECONDS * 1000) };
  }

  return { createUploadUrl, completeUpload, createDownloadUrl };
}

export type MediaService = ReturnType<typeof createMediaService>;
