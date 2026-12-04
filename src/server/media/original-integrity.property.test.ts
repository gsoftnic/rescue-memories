import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { analyzePhotograph, type BedrockInvoker } from "../ai-processing/bedrock";
import { InMemoryJobRepository } from "../ai-processing/job-repository-memory";
import { claimNextPendingJob, completeJob, enqueueJob } from "../ai-processing/jobs";
import { InMemoryOwnershipRepository } from "../shared/repositories/memory";
import { InMemoryStorage } from "../storage/types";
import { InMemoryMediaRepository } from "./repository";
import { createMediaService } from "./service";

// Feature: rescue-memories-mvp, Property 13: Original media is byte-identical and immune to AI processing
// **Validates: Requirements 5.9**

const aiResponse = JSON.stringify({
  content: [
    {
      type: "text",
      text: JSON.stringify({
        description: "A black and white photograph that appears to show two people standing by a car.",
        visibleText: [],
        nothingDiscernible: false,
        suggestions: ["A possible family outing, supported by the car in the photograph."],
        questions: ["Who is in the photograph?", "When was it taken?", "Where was it taken?"],
      }),
    },
  ],
});

const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0];

describe("Property 13: original media integrity", () => {
  it("stored bytes stay identical after upload and any number of AI analysis runs", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 12, maxLength: 2048 }),
        fc.integer({ min: 0, max: 3 }),
        async (tail, runs) => {
          const original = new Uint8Array([...JPEG_HEADER, ...tail]);

          const ownership = new InMemoryOwnershipRepository();
          ownership.addAltar({ id: "a1", ownerId: "u1" });
          ownership.addMemorial({ id: "m1", altarId: "a1" });
          const mediaRepo = new InMemoryMediaRepository();
          const storage = new InMemoryStorage();
          const service = createMediaService({ repo: mediaRepo, ownership, storage, newId: () => "p1" });
          const insert = mediaRepo.insertPhotograph.bind(mediaRepo);
          mediaRepo.insertPhotograph = async (p) => {
            ownership.addRecord("photograph", p.id, p.memorialId);
            return insert(p);
          };

          const { photographId } = await service.createUploadUrl("u1", "m1", {
            mime: "image/jpeg",
            size: original.length,
          });
          const key = `photographs/m1/${photographId}.jpg`;
          storage.objects.set(key, original.slice());
          expect(await service.completeUpload("u1", photographId)).toEqual({ status: "Available" });

          const readBack = () => Buffer.from(storage.objects.get(key)!);
          expect(readBack().equals(Buffer.from(original))).toBe(true);

          const jobRepo = new InMemoryJobRepository();
          jobRepo.addPhotograph(photographId, "m1");
          const bedrock: BedrockInvoker = { invokeModel: async () => aiResponse };
          const aiDeps = {
            bedrock,
            storage,
            modelId: "model-x",
            getPhotograph: async (id: string) => {
              const p = await mediaRepo.findPhotograph(id);
              return p ? { storageKey: p.storageKey, mimeType: p.mimeType } : null;
            },
          };

          for (let i = 0; i < runs; i++) {
            await enqueueJob(photographId, { repo: jobRepo });
            const job = await claimNextPendingJob({ repo: jobRepo });
            expect(job).not.toBeNull();
            const out = await analyzePhotograph(photographId, aiDeps);
            expect(readBack().equals(Buffer.from(original))).toBe(true);
            const done = await completeJob(job!.id, out.result, out.provenance, { repo: jobRepo });
            expect(done.outcome).toBe("stored");
            // A repeated completion is a no-op as well.
            await completeJob(job!.id, out.result, out.provenance, { repo: jobRepo });
            expect(readBack().equals(Buffer.from(original))).toBe(true);
          }

          expect(storage.objects.size).toBe(1);
          expect(readBack().equals(Buffer.from(original))).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
