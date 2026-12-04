/**
 * Pure description of the demonstration data (Req 17.7). No I/O here, so it can be
 * unit tested without a database. `prisma/seed.ts` writes the plan in one transaction.
 *
 * Candle_State is per Memorial, so each state gets its own Memorial:
 *   Unlit        no pending suggestions, no active jobs, no Confirmed Memory
 *   Pale_Flame   pending AI suggestions awaiting review
 *   Golden_Flame a Confirmed Memory and nothing pending
 *
 * Photographs use storage keys under `demo/`. No object exists at those keys, so the
 * UI shows its "photograph unavailable" placeholder for them (demo-only keys).
 */
import type { CandleState } from "@/server/candle/calculator";

/** `.invalid` is a reserved TLD (RFC 2606): this address can never be a real mailbox. */
export const DEMO_USER_EMAIL = "demo-user@rescue-memories.invalid";
export const DEMO_ALTAR_NAME = "Demonstration Altar";
export const DEMO_KEY_PREFIX = "demo/";
export const DEMO_AI_MODEL_ID = "demo-seed";
export const DEMO_AI_PROMPT_VERSION = "demo-seed-v1";
export const DEMO_PASSWORD_ENV = "DEMO_USER_PASSWORD";

export class SeedConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedConfigError";
  }
}

export type SeedConfig = { enabled: false } | { enabled: true; password: string };

/** Seeding runs only when SEED_DEMO_DATA is exactly "true". The password comes from the environment. */
export function resolveSeedConfig(env: Record<string, string | undefined>): SeedConfig {
  if (env.SEED_DEMO_DATA !== "true") return { enabled: false };
  const password = env[DEMO_PASSWORD_ENV];
  if (!password) {
    throw new SeedConfigError(`${DEMO_PASSWORD_ENV} must be set when SEED_DEMO_DATA=true.`);
  }
  // Same bounds the sign-up form enforces (12 to 128 characters).
  if (password.length < 12 || password.length > 128) {
    throw new SeedConfigError(`${DEMO_PASSWORD_ENV} must be between 12 and 128 characters.`);
  }
  return { enabled: true, password };
}

export interface DemoSuggestion {
  text: string;
  reviewStatus: "PENDING_REVIEW" | "REJECTED";
}
export interface DemoMemory {
  text: string;
  /** Always a confirmed, family-reviewed memory in the demo. */
  reviewStatus: "CONFIRMED";
}
export interface DemoPhotograph {
  storageKey: string;
  mimeType: "image/jpeg";
  sizeBytes: number;
  description: string | null;
  suggestions: DemoSuggestion[];
  questions: string[];
  memories: DemoMemory[];
}
export interface DemoMemorial {
  name: string;
  birthDate: Date;
  deathDate: Date;
  expectedCandle: CandleState;
  photographs: DemoPhotograph[];
}

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

export function buildDemoPlan(): DemoMemorial[] {
  return [
    {
      name: "Eleanor Whitfield (demo)",
      birthDate: utc(1931, 4, 12),
      deathDate: utc(2009, 11, 3),
      expectedCandle: "Unlit",
      photographs: [
        {
          storageKey: `${DEMO_KEY_PREFIX}unlit-1.jpg`,
          mimeType: "image/jpeg",
          sizeBytes: 1024,
          description: null,
          suggestions: [],
          questions: [],
          memories: [],
        },
      ],
    },
    {
      name: "Tomas Alvarez (demo)",
      birthDate: utc(1944, 8, 30),
      deathDate: utc(2015, 2, 17),
      expectedCandle: "Pale_Flame",
      photographs: [
        {
          storageKey: `${DEMO_KEY_PREFIX}pale-1.jpg`,
          mimeType: "image/jpeg",
          sizeBytes: 1024,
          description: "A man in a straw hat stands beside a wooden boat on a shore. The sky looks overcast.",
          suggestions: [
            { text: "This may show a fishing trip near a harbor.", reviewStatus: "PENDING_REVIEW" },
            { text: "The boat appears to be painted blue.", reviewStatus: "PENDING_REVIEW" },
          ],
          questions: ["Do you recall where this photograph was taken?"],
          memories: [],
        },
      ],
    },
    {
      name: "Mira Okafor (demo)",
      birthDate: utc(1952, 1, 22),
      deathDate: utc(2020, 6, 9),
      expectedCandle: "Golden_Flame",
      photographs: [
        {
          storageKey: `${DEMO_KEY_PREFIX}golden-1.jpg`,
          mimeType: "image/jpeg",
          sizeBytes: 1024,
          description: "A woman sits at a kitchen table with a large bowl of flour in front of her.",
          suggestions: [],
          questions: [],
          memories: [
            {
              text: "Mira baked bread every Sunday, and the whole street smelled of it by noon.",
              reviewStatus: "CONFIRMED",
            },
          ],
        },
      ],
    },
  ];
}

/** Candle inputs implied by a planned Memorial, for checking the plan against the calculator. */
export function candleCountsForPlan(m: DemoMemorial) {
  const ps = m.photographs;
  return {
    pendingSuggestions: ps.flatMap((p) => p.suggestions).filter((s) => s.reviewStatus === "PENDING_REVIEW").length,
    activeJobs: 0,
    confirmedMemories: ps.flatMap((p) => p.memories).filter((x) => x.reviewStatus === "CONFIRMED").length,
  };
}
