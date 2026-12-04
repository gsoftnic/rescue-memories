import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, RateLimitedError, ValidationError, toHttpResponse } from "./errors";
import { createLogger } from "./logger";
import { requireOwnedAltar, requireOwnedMemorial, requireOwnedRecord } from "./ownership";
import { InMemoryOwnershipRepository } from "./repositories/memory";
import { boundedText, parseOrThrow } from "./validation";

function seed() {
  const repo = new InMemoryOwnershipRepository();
  repo.addAltar({ id: "altarB", ownerId: "B" });
  repo.addMemorial({ id: "memB", altarId: "altarB" });
  for (const kind of ["photograph", "memory", "suggestion", "question", "job"] as const) {
    repo.addRecord(kind, `${kind}1`, "memB");
  }
  return repo;
}

describe("toHttpResponse", () => {
  it("maps typed errors", async () => {
    expect((await toHttpResponse(new ValidationError("name", "bad"))).status).toBe(400);
    expect(await toHttpResponse(new ValidationError("name", "bad")).json()).toEqual({
      errorType: "validation",
      field: "name",
      message: "bad",
    });
    expect(toHttpResponse(new ConflictError("dup")).status).toBe(409);
    expect(toHttpResponse(new RateLimitedError(30)).status).toBe(429);
  });

  it("returns a generic 500 and logs only the error name", async () => {
    const lines: string[] = [];
    const res = toHttpResponse(new Error("secret memory text"), createLogger((l) => lines.push(l)));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
    expect(lines.join()).not.toContain("secret");
  });
});

describe("ownership helpers", () => {
  it("allows the owner", async () => {
    const repo = seed();
    await expect(requireOwnedAltar(repo, "B", "altarB")).resolves.toBeTruthy();
    await expect(requireOwnedMemorial(repo, "B", "memB")).resolves.toBeTruthy();
    await expect(requireOwnedRecord(repo, "B", "job", "job1")).resolves.toEqual({ id: "memB", altarId: "altarB" });
  });

  it("non-owned and nonexistent produce identical 404 responses", async () => {
    const repo = seed();
    const kinds = ["photograph", "memory", "suggestion", "question", "job"] as const;
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...kinds), fc.boolean(), async (kind, exists) => {
        const id = exists ? `${kind}1` : "missing";
        const err = await requireOwnedRecord(repo, "A", kind, id).catch((e) => e);
        expect(err).toBeInstanceOf(NotFoundError);
        const res = toHttpResponse(err);
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ errorType: "not_found", message: "Not found" });
      }),
    );
    await expect(requireOwnedAltar(repo, "A", "altarB")).rejects.toBeInstanceOf(NotFoundError);
    await expect(requireOwnedMemorial(repo, "A", "memB")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("validation helpers", () => {
  it("rejects whitespace-only and over-length, accepts trimmed", () => {
    const schema = boundedText("Name", 80);
    expect(() => parseOrThrow(schema, "   ")).toThrow(ValidationError);
    expect(() => parseOrThrow(schema, "x".repeat(81))).toThrow(ValidationError);
    expect(parseOrThrow(schema, "  Rosa ")).toBe("Rosa");
  });
});

describe("logger", () => {
  it("redacts content fields and does not serialize objects", () => {
    const lines: string[] = [];
    const log = createLogger((l) => lines.push(l));
    log.info("event", { memoryText: "grandma baked", answer: "x", photoBytes: 5, userId: "u1", nested: { a: "leak" } });
    const out = lines[0]!;
    expect(out).not.toContain("grandma");
    expect(out).not.toContain("leak");
    expect(out).toContain("u1");
  });
});
