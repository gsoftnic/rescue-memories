import { describe, expect, it } from "vitest";
import { AnalysisFailedError } from "../shared/errors";
import { InMemoryStorage } from "../storage/types";
import { analyzePhotograph, type BedrockInvoker } from "./bedrock";
import { PROMPT_VERSION } from "./prompt";

const good = {
  description: "A black and white photograph that appears to show two people standing by a car.",
  visibleText: [],
  nothingDiscernible: false,
  suggestions: ["A possible family outing, supported by the car in the photograph."],
  questions: ["Who is in the photograph?", "When was it taken?", "Where was it taken?"],
};

const envelope = (obj: unknown, wrap = false) =>
  JSON.stringify({
    content: [{ type: "text", text: wrap ? "```json\n" + JSON.stringify(obj) + "\n```" : JSON.stringify(obj) }],
  });

function setup(invoke: BedrockInvoker["invokeModel"], timeoutMs?: number) {
  const storage = new InMemoryStorage();
  storage.objects.set("k.jpg", new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]));
  const requests: string[] = [];
  const bedrock: BedrockInvoker = {
    invokeModel: (args) => {
      requests.push(args.body);
      return invoke(args);
    },
  };
  const deps = {
    bedrock,
    storage,
    modelId: "model-x",
    timeoutMs,
    now: () => new Date("2024-01-01T00:00:00Z"),
    getPhotograph: async (id: string) => (id === "p1" ? { storageKey: "k.jpg", mimeType: "image/jpeg" } : null),
  };
  return { deps, requests };
}

describe("analyzePhotograph", () => {
  it("returns a validated result with provenance and a request free of user data", async () => {
    const { deps, requests } = setup(async () => envelope(good, true));
    const out = await analyzePhotograph("p1", deps);
    expect(out.result.description).toBe(good.description);
    expect(out.provenance).toEqual({
      modelId: "model-x",
      promptVersion: PROMPT_VERSION,
      generatedAtUtc: new Date("2024-01-01T00:00:00Z"),
    });
    const body = JSON.parse(requests[0]);
    expect(body.messages[0].content[0].source.data).toBe(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString("base64"));
    expect(requests[0]).not.toMatch(/p1|email|userId|memorial/i);
  });

  it("drops unsafe items and fails when minimums are no longer met", async () => {
    const bad = { ...good, questions: ["Who is in the photograph?", "Where did I take it?", "When was it?"] };
    const { deps } = setup(async () => envelope(bad));
    await expect(analyzePhotograph("p1", deps)).rejects.toBeInstanceOf(AnalysisFailedError);
  });

  it("keeps clean items when enough remain", async () => {
    const more = { ...good, suggestions: [...good.suggestions, "My memory of the day."] };
    const { deps } = setup(async () => envelope(more));
    const out = await analyzePhotograph("p1", deps);
    expect(out.result.suggestions).toEqual(good.suggestions);
    expect(out.discardedCount).toBe(1);
  });

  it("throws AnalysisFailedError on schema-invalid output", async () => {
    const { deps } = setup(async () => envelope({ ...good, description: "" }));
    await expect(analyzePhotograph("p1", deps)).rejects.toBeInstanceOf(AnalysisFailedError);
  });

  it("throws a user-safe error when Bedrock fails", async () => {
    const { deps } = setup(async () => {
      throw new Error("AccessDenied AKIASECRET");
    });
    const err = await analyzePhotograph("p1", deps).catch((e) => e);
    expect(err).toBeInstanceOf(AnalysisFailedError);
    expect(err.message).not.toMatch(/AKIA|AccessDenied/);
  });

  it("times out and aborts the request", async () => {
    let aborted = false;
    const { deps } = setup(
      ({ signal }) =>
        new Promise<string>((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
      20,
    );
    const err = await analyzePhotograph("p1", deps).catch((e) => e);
    expect(err).toBeInstanceOf(AnalysisFailedError);
    expect(aborted).toBe(true);
  });

  it("fails when the photograph is missing or has no model id", async () => {
    const { deps } = setup(async () => envelope(good));
    await expect(analyzePhotograph("nope", deps)).rejects.toBeInstanceOf(AnalysisFailedError);
    await expect(analyzePhotograph("p1", { ...deps, modelId: " " })).rejects.toBeInstanceOf(AnalysisFailedError);
  });
});
