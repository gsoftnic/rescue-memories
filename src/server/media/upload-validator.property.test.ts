import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { MAX_UPLOAD_BYTES, validateUpload, type ImageFormat } from "./upload-validator";

// Feature: rescue-memories-mvp, Property 12: Upload validation is all-or-nothing across four checks
// **Validates: Requirements 5.3, 5.4, 18.9**

type Fmt = ImageFormat | "other";

const MIME: Record<Fmt, string[]> = {
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  other: ["image/gif", "application/pdf", "text/plain", ""],
};
const EXT: Record<Fmt, string[]> = {
  jpeg: ["jpg", "jpeg", ".JPG", "JPEG"],
  png: ["png", ".PNG"],
  webp: ["webp", "WebP"],
  other: ["gif", "exe", "txt", ""],
};

function magic(f: Fmt, tail: number[]): Uint8Array {
  switch (f) {
    case "jpeg":
      return Uint8Array.from([0xff, 0xd8, 0xff, ...tail]);
    case "png":
      return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...tail]);
    case "webp":
      return Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, ...tail]);
    default:
      return Uint8Array.from([0x47, 0x49, 0x46, 0x38, ...tail]); // GIF8
  }
}

const fmtArb = fc.constantFrom<Fmt>("jpeg", "png", "webp", "other");
const sizeArb = fc.oneof(
  fc.integer({ min: 1, max: MAX_UPLOAD_BYTES }),
  fc.constantFrom(0, -1, 1, MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES + 1),
  fc.integer({ min: MAX_UPLOAD_BYTES + 1, max: MAX_UPLOAD_BYTES * 3 }),
);

describe("Property 12: upload validation is all-or-nothing", () => {
  it("accepts iff size in (0,10MB] and mime, extension, magic bytes agree on one allowed format", () => {
    fc.assert(
      fc.property(
        sizeArb,
        fmtArb,
        fmtArb,
        fmtArb,
        fc.nat(3),
        fc.nat(3),
        fc.array(fc.integer({ min: 0, max: 255 }), { maxLength: 16 }),
        (size, mf, ef, bf, mi, ei, tail) => {
          const mimes = MIME[mf];
          const exts = EXT[ef];
          const declaredMime = mimes[mi % mimes.length];
          const extension = exts[ei % exts.length];
          const result = validateUpload({ size, declaredMime, extension, bytes: magic(bf, tail) });

          const shouldAccept = size > 0 && size <= MAX_UPLOAD_BYTES && mf !== "other" && mf === ef && mf === bf;
          expect(result.ok).toBe(shouldAccept);
          if (result.ok) expect(result.format).toBe(mf);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("rejects bytes too short to hold a signature", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 2 }), (bytes) => {
        expect(
          validateUpload({ size: 100, declaredMime: "image/jpeg", extension: "jpg", bytes }).ok,
        ).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
