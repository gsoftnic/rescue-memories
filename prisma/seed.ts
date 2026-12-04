/**
 * Demonstration seed (Req 17.7, 17.9). Run with `npm run db:seed`.
 *
 * - Does nothing unless SEED_DEMO_DATA=true.
 * - Password for the demo user comes from DEMO_USER_PASSWORD (never hardcoded).
 * - Everything is written in one transaction: on any failure nothing is kept.
 * - Idempotent: if the demo user already exists, it exits cleanly without writing.
 * - Photograph storage keys are demo-only (`demo/...`); no S3 objects are created.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/server/auth/service";
import {
  DEMO_AI_MODEL_ID,
  DEMO_AI_PROMPT_VERSION,
  DEMO_ALTAR_NAME,
  DEMO_USER_EMAIL,
  buildDemoPlan,
  resolveSeedConfig,
} from "../src/server/seed/demo-data";

async function main(): Promise<void> {
  const config = resolveSeedConfig(process.env);
  if (!config.enabled) {
    console.log("Demo seed skipped: SEED_DEMO_DATA is not 'true'.");
    return;
  }

  const db = new PrismaClient();
  try {
    if (await db.user.findUnique({ where: { email: DEMO_USER_EMAIL }, select: { id: true } })) {
      console.log("Demo data already present. Nothing changed.");
      return;
    }
    const passwordHash = await hashPassword(config.password);
    const plan = buildDemoPlan();
    const generatedAt = new Date();

    await db.$transaction(
      async (tx) => {
        const user = await tx.user.create({ data: { email: DEMO_USER_EMAIL, passwordHash } });
        const altar = await tx.altar.create({ data: { ownerId: user.id, name: DEMO_ALTAR_NAME } });

        for (const m of plan) {
          const memorial = await tx.memorial.create({
            data: { altarId: altar.id, name: m.name, birthDate: m.birthDate, deathDate: m.deathDate },
          });
          for (const p of m.photographs) {
            const analyzed = p.description !== null;
            const photo = await tx.photograph.create({
              data: {
                memorialId: memorial.id,
                storageKey: p.storageKey,
                mimeType: p.mimeType,
                sizeBytes: p.sizeBytes,
                status: "AVAILABLE",
                ...(analyzed
                  ? {
                      description: p.description,
                      descriptionModelId: DEMO_AI_MODEL_ID,
                      descriptionPromptVersion: DEMO_AI_PROMPT_VERSION,
                      descriptionGeneratedAtUtc: generatedAt,
                    }
                  : {}),
              },
            });
            // A finished job (never an active one), so the Pale/Golden state comes from the data itself.
            const job = analyzed
              ? await tx.processingJob.create({
                  data: {
                    photographId: photo.id,
                    status: "COMPLETED",
                    startedAt: generatedAt,
                    completedAt: generatedAt,
                    aiModelId: DEMO_AI_MODEL_ID,
                    aiPromptVersion: DEMO_AI_PROMPT_VERSION,
                    aiGeneratedAtUtc: generatedAt,
                  },
                })
              : null;
            for (const s of p.suggestions) {
              await tx.memorySuggestion.create({
                data: { photographId: photo.id, processingJobId: job?.id, text: s.text, reviewStatus: s.reviewStatus },
              });
            }
            for (const q of p.questions) {
              await tx.contextualQuestion.create({
                data: { memorialId: memorial.id, photographId: photo.id, text: q },
              });
            }
            for (const mem of p.memories) {
              const memory = await tx.memory.create({
                data: {
                  memorialId: memorial.id,
                  photographId: photo.id,
                  text: mem.text,
                  provenance: "FAMILY_PROVIDED",
                  reviewStatus: mem.reviewStatus,
                },
              });
              await tx.memoryVersion.create({
                data: { memoryId: memory.id, text: mem.text, provenance: "FAMILY_PROVIDED" },
              });
            }
          }
        }
      },
      { timeout: 30_000 },
    );
    console.log(`Demo data created for ${DEMO_USER_EMAIL} (${plan.length} Memorials).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  // Name the error type only; never print the password or database URL.
  const kind = e instanceof Error ? e.name : "Error";
  console.error(`Demonstration content is unavailable: seeding failed (${kind}). No data was changed.`);
  process.exitCode = 1;
});
