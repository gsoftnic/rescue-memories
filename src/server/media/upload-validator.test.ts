import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, validateUpload } from "./upload-validator";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

describe("validateUpload", () => {
  it("accepts matching JPEG, PNG, WebP", () => {
    expect(validateUpload({ size: 10, declaredMime: "image/jpeg", extension: "jpg", bytes: jpeg })).toEqual({ ok: true, format: "jpeg" });
    expect(validateUpload({ size: 10, declaredMime: "image/png", extension: ".PNG", bytes: png })).toEqual({ ok: true, format: "png" });
    expect(validateUpload({ size: MAX_UPLOAD_BYTES, declaredMime: "image/webp", extension: "webp", bytes: webp })).toEqual({ ok: true, format: "webp" });
  });

  it("rejects bad sizes", () => {
    for (const size of [0, -1, MAX_UPLOAD_BYTES + 1]) {
      expect(validateUpload({ size, declaredMime: "image/png", extension: "png", bytes: png })).toEqual({ ok: false, failedCheck: "size" });
    }
  });

  it("names the first failed check", () => {
    expect(validateUpload({ size: 5, declaredMime: "image/gif", extension: "png", bytes: png })).toEqual({ ok: false, failedCheck: "mime" });
    expect(validateUpload({ size: 5, declaredMime: "image/png", extension: "gif", bytes: png })).toEqual({ ok: false, failedCheck: "extension" });
    expect(validateUpload({ size: 5, declaredMime: "image/png", extension: "png", bytes: new Uint8Array([1, 2, 3]) })).toEqual({ ok: false, failedCheck: "signature" });
  });

  it("rejects disguised files whose values disagree", () => {
    expect(validateUpload({ size: 5, declaredMime: "image/png", extension: "png", bytes: jpeg })).toEqual({ ok: false, failedCheck: "agreement" });
    expect(validateUpload({ size: 5, declaredMime: "image/png", extension: "jpg", bytes: png })).toEqual({ ok: false, failedCheck: "agreement" });
  });
});
