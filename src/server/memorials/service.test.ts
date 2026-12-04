import { beforeEach, describe, expect, it } from "vitest";
import { NOT_FOUND_BODY, NotFoundError, ValidationError, toHttpResponse } from "../shared/errors";
import { InMemoryMemorialRepository } from "./memory-repository";
import { MEMORIAL_NAME_MAX, createMemorialService } from "./service";

const NOW = new Date("2024-06-15T12:00:00.000Z");

let repo: InMemoryMemorialRepository;
let service: ReturnType<typeof createMemorialService>;

beforeEach(() => {
  repo = new InMemoryMemorialRepository();
  repo.addAltar({ id: "altar_a", ownerId: "user_a" });
  repo.addAltar({ id: "altar_b", ownerId: "user_b" });
  service = createMemorialService({ repo, now: () => NOW });
});

async function expectValidation(p: Promise<unknown>, field: string) {
  const err = await p.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(ValidationError);
  expect((err as ValidationError).field).toBe(field);
  return err as ValidationError;
}

describe("name length boundaries (Req 4.2)", () => {
  it("accepts 1 and 100 characters", async () => {
    expect((await service.createMemorial("user_a", "altar_a", { name: "A" })).name).toBe("A");
    const max = "x".repeat(MEMORIAL_NAME_MAX);
    expect((await service.createMemorial("user_a", "altar_a", { name: max })).name).toBe(max);
  });

  it.each([
    ["empty", ""],
    ["whitespace only", "   \t "],
    ["101 characters", "x".repeat(MEMORIAL_NAME_MAX + 1)],
  ])("rejects %s with a name-field message naming 1 to 100", async (_label, name) => {
    const err = await expectValidation(service.createMemorial("user_a", "altar_a", { name }), "name");
    expect(err.userMessage).toContain("1");
    expect(err.userMessage).toContain("100");
  });

  it("creates no Memorial when the name is rejected", async () => {
    await expectValidation(service.createMemorial("user_a", "altar_a", { name: "" }), "name");
    expect(await repo.getMemorial("mem_1")).toBeNull();
  });
});

describe("date ordering (Req 4.4)", () => {
  it("rejects a death date earlier than the birth date", async () => {
    const err = await expectValidation(
      service.createMemorial("user_a", "altar_a", {
        name: "Ana",
        birthDate: new Date("1950-05-02"),
        deathDate: new Date("1950-05-01"),
      }),
      "deathDate",
    );
    expect(err.userMessage).toMatch(/earlier than the birth date/);
    expect(await repo.getMemorial("mem_1")).toBeNull();
  });

  it("accepts equal birth and death dates", async () => {
    const m = await service.createMemorial("user_a", "altar_a", {
      name: "Ana",
      birthDate: new Date("1950-05-01"),
      deathDate: new Date("1950-05-01"),
    });
    expect(m.deathDate).toEqual(new Date("1950-05-01"));
  });

  it("leaves stored data unchanged when an update breaks ordering", async () => {
    const m = await service.createMemorial("user_a", "altar_a", {
      name: "Ana",
      birthDate: new Date("1950-05-01"),
      deathDate: new Date("2000-01-01"),
    });
    await expectValidation(service.updateMemorial("user_a", m.id, { deathDate: new Date("1940-01-01"), name: "Changed" }), "deathDate");
    const stored = await service.getMemorial("user_a", m.id);
    expect(stored.name).toBe("Ana");
    expect(stored.deathDate).toEqual(new Date("2000-01-01"));
  });
});

describe("future dates (Req 4.5)", () => {
  it("rejects a future birth date naming birthDate", async () => {
    const err = await expectValidation(
      service.createMemorial("user_a", "altar_a", { name: "Ana", birthDate: new Date("2024-06-16T00:00:00Z") }),
      "birthDate",
    );
    expect(err.userMessage).toMatch(/future/);
  });

  it("rejects a future death date naming deathDate", async () => {
    await expectValidation(
      service.createMemorial("user_a", "altar_a", { name: "Ana", deathDate: new Date("2030-01-01") }),
      "deathDate",
    );
  });

  it("accepts today and rejects tomorrow", async () => {
    const today = await service.createMemorial("user_a", "altar_a", { name: "Ana", deathDate: new Date("2024-06-15T00:00:00Z") });
    expect(today.deathDate).not.toBeNull();
    await expectValidation(
      service.createMemorial("user_a", "altar_a", { name: "Ana", deathDate: new Date("2024-06-16T00:00:00Z") }),
      "deathDate",
    );
  });

  it("rejects a future date on update and keeps stored data", async () => {
    const m = await service.createMemorial("user_a", "altar_a", { name: "Ana" });
    await expectValidation(service.updateMemorial("user_a", m.id, { birthDate: new Date("2099-01-01") }), "birthDate");
    expect((await service.getMemorial("user_a", m.id)).birthDate).toBeNull();
  });
});

describe("non-owned Memorial (Req 4.10)", () => {
  it("returns the 404 shape for another user's Memorial, identical to a missing one", async () => {
    const m = await service.createMemorial("user_a", "altar_a", { name: "Ana" });

    const notOwned = await service.getMemorial("user_b", m.id).catch((e) => e);
    const missing = await service.getMemorial("user_b", "mem_missing").catch((e) => e);
    expect(notOwned).toBeInstanceOf(NotFoundError);
    expect(missing).toBeInstanceOf(NotFoundError);

    for (const err of [notOwned, missing]) {
      const res = toHttpResponse(err);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOT_FOUND_BODY);
    }
  });

  it("rejects update and create in another user's scope without changing data", async () => {
    const m = await service.createMemorial("user_a", "altar_a", { name: "Ana" });
    await expect(service.updateMemorial("user_b", m.id, { name: "Hacked" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.createMemorial("user_b", "altar_a", { name: "Intruder" })).rejects.toBeInstanceOf(NotFoundError);
    expect((await service.getMemorial("user_a", m.id)).name).toBe("Ana");
    expect(await repo.getMemorial("mem_2")).toBeNull();
  });
});
