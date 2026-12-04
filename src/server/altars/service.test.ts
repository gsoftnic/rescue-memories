import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../shared/errors";
import { createAltarService, UniqueOwnerViolation, type Altar, type AltarRepository } from "./service";

function memoryRepo(raceOnInsert = false): AltarRepository {
  const altars = new Map<string, Altar>();
  let n = 0;
  return {
    async findAltar(id) {
      const a = altars.get(id);
      return a ? { id: a.id, ownerId: a.ownerId } : null;
    },
    async findByOwner(ownerId) {
      return [...altars.values()].find((a) => a.ownerId === ownerId) ?? null;
    },
    async insert(ownerId, name) {
      if (raceOnInsert || [...altars.values()].some((a) => a.ownerId === ownerId)) throw new UniqueOwnerViolation();
      const now = new Date();
      const a = { id: `a${++n}`, ownerId, name, createdAt: now, updatedAt: now };
      altars.set(a.id, a);
      return a;
    },
    async updateName(id, name) {
      const a = { ...altars.get(id)!, name, updatedAt: new Date() };
      altars.set(id, a);
      return a;
    },
  };
}

describe("altar service", () => {
  it("creates one altar and exposes no visibility field", async () => {
    const svc = createAltarService(memoryRepo());
    const altar = await svc.createAltar("u1", "  Family  ");
    expect(altar.name).toBe("Family");
    expect(Object.keys(altar).some((k) => /public|visib|private/i.test(k))).toBe(false);
    expect(await svc.getAltarForUser("u1")).toEqual(altar);
  });

  it("rejects a second altar, including a concurrent unique violation", async () => {
    const svc = createAltarService(memoryRepo());
    await svc.createAltar("u1", "A");
    await expect(svc.createAltar("u1", "B")).rejects.toBeInstanceOf(ConflictError);
    await expect(createAltarService(memoryRepo(true)).createAltar("u2", "A")).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects invalid names and accepts the 80-char boundary", async () => {
    const svc = createAltarService(memoryRepo());
    for (const bad of ["", "   ", "\n\t", "x".repeat(81), 5]) {
      await expect(svc.createAltar("u1", bad)).rejects.toBeInstanceOf(ValidationError);
    }
    await expect(svc.getAltarForUser("u1")).rejects.toBeInstanceOf(NotFoundError);
    expect((await svc.createAltar("u1", "x".repeat(80))).name).toHaveLength(80);
  });

  it("renames for the owner and returns identical NotFound for non-owner or missing", async () => {
    const svc = createAltarService(memoryRepo());
    const altar = await svc.createAltar("u1", "A");
    expect((await svc.renameAltar("u1", altar.id, "B")).name).toBe("B");
    await expect(svc.renameAltar("u1", altar.id, " ")).rejects.toBeInstanceOf(ValidationError);
    expect((await svc.getAltarForUser("u1")).name).toBe("B");
    await expect(svc.renameAltar("u2", altar.id, "")).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.renameAltar("u2", "missing", "ok")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("measures name length after trimming, on create and rename", async () => {
    const svc = createAltarService(memoryRepo());
    const altar = await svc.createAltar("u1", `  ${"x".repeat(80)}  `);
    expect(altar.name).toHaveLength(80);
    await expect(svc.renameAltar("u1", altar.id, "x".repeat(81))).rejects.toBeInstanceOf(ValidationError);
    expect((await svc.renameAltar("u1", altar.id, "y".repeat(80))).name).toHaveLength(80);
    expect((await svc.renameAltar("u1", altar.id, "z")).name).toBe("z");
  });

  it("allows different users to each create one altar", async () => {
    const svc = createAltarService(memoryRepo());
    await svc.createAltar("u1", "A");
    await expect(svc.createAltar("u2", "A")).resolves.toBeTruthy();
  });

  it("accepts a name iff trimmed length is within 1..80", () => {
    fc.assert(
      fc.asyncProperty(fc.string({ maxLength: 120 }), async (name) => {
        const ok = name.trim().length >= 1 && name.trim().length <= 80;
        const p = createAltarService(memoryRepo()).createAltar("u", name);
        if (ok) await expect(p).resolves.toBeTruthy();
        else await expect(p).rejects.toBeInstanceOf(ValidationError);
      }),
    );
  });
});
