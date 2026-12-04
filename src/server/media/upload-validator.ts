/**
 * Pure upload validator (Req 5.3, 5.4, 5.5).
 * No I/O: callers pass the declared metadata and the first bytes of the object.
 */

export const MAX_UPLOAD_BYTES = 10_485_760;

export type ImageFormat = "jpeg" | "png" | "webp";

export type UploadCheck = "size" | "mime" | "extension" | "signature" | "agreement";

export type ValidationResult =
  | { ok: true; format: ImageFormat }
  | { ok: false; failedCheck: UploadCheck };

export interface UploadInput {
  size: number;
  declaredMime: string;
  extension: string;
  bytes: Uint8Array;
}

const MIME_TO_FORMAT: Record<string, ImageFormat> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

const EXTENSION_TO_FORMAT: Record<string, ImageFormat> = {
  jpg: "jpeg",
  jpeg: "jpeg",
  png: "png",
  webp: "webp",
};

function startsWith(bytes: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

/** Magic-byte sniffing table. Returns the detected format or null. */
export function sniffFormat(bytes: Uint8Array): ImageFormat | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  // WebP: "RIFF" <4 size bytes> "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return "webp";
  }
  return null;
}

/** Returns the first failed check by name, or the agreed format. */
export function validateUpload(input: UploadInput): ValidationResult {
  const { size, declaredMime, extension, bytes } = input;

  if (!Number.isFinite(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
    return { ok: false, failedCheck: "size" };
  }

  const mimeFormat = MIME_TO_FORMAT[String(declaredMime).trim().toLowerCase()];
  if (!mimeFormat) return { ok: false, failedCheck: "mime" };

  const ext = String(extension).trim().toLowerCase().replace(/^\./, "");
  const extFormat = EXTENSION_TO_FORMAT[ext];
  if (!extFormat) return { ok: false, failedCheck: "extension" };

  const sigFormat = sniffFormat(bytes);
  if (!sigFormat) return { ok: false, failedCheck: "signature" };

  if (mimeFormat !== extFormat || mimeFormat !== sigFormat) {
    return { ok: false, failedCheck: "agreement" };
  }

  return { ok: true, format: mimeFormat };
}
