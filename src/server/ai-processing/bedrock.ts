import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { AnalysisFailedError } from "../shared/errors";
import type { StorageClient } from "../storage/types";
import type { AiProvenance } from "./job-repository";
import { buildAnalysisPrompt, PROMPT_VERSION } from "./prompt";
import { filterAiResult } from "./safety-filter";
import { parseAiResult, type AiResult } from "./schema";

/**
 * Bedrock AI Service (Req 6.5, 6.6, 6.13, 7.3, 7.4, 7.11, 7.12, 15.1, 15.10).
 *
 * Reads the photograph server-side, calls Bedrock InvokeModel (60 s timeout), validates
 * with the schema, applies the safety filter, and returns the result with provenance in
 * the shape `completeJob` expects. The request carries only the image and the static
 * prompt: no email, user id, or memorial id. Credentials come from the environment and
 * never leave the server. Failures surface as `AnalysisFailedError` with a user-safe message.
 */

export const ANALYSIS_TIMEOUT_MS = 60_000;
export const MAX_IMAGE_BYTES = 10_485_760;
const MAX_OUTPUT_TOKENS = 2000;

const SAFE_FAILURE = "We couldn't analyze this photograph. Please try again.";
const SAFE_TIMEOUT = "The analysis took too long. Please try again.";
const SAFE_INVALID = "We couldn't produce a usable description for this photograph. Please try again.";

/** Minimal Bedrock surface; tests inject a fake. */
export interface BedrockInvoker {
  invokeModel(args: { modelId: string; body: string; signal: AbortSignal }): Promise<string>;
}

export interface PhotographSource {
  storageKey: string;
  mimeType: string;
}

export interface BedrockServiceDeps {
  bedrock?: BedrockInvoker;
  storage?: StorageClient;
  /** Resolves the stored object location for a photograph id. */
  getPhotograph?: (photographId: string) => Promise<PhotographSource | null>;
  modelId?: string;
  timeoutMs?: number;
  now?: () => Date;
}

export interface AnalysisOutput {
  /** Schema-valid, safety-filtered result. Pass to `completeJob`. */
  result: AiResult;
  provenance: AiProvenance;
  /** Items the safety filter dropped. */
  discardedCount: number;
}

/** Real client. Credentials come from AWS_* environment variables only. */
export function createBedrockInvoker(env: Record<string, string | undefined> = process.env): BedrockInvoker {
  const { AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY } = env;
  if (!AWS_REGION || !AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY) {
    throw new Error("Missing Bedrock configuration");
  }
  const client = new BedrockRuntimeClient({
    region: AWS_REGION,
    credentials: { accessKeyId: AWS_ACCESS_KEY_ID, secretAccessKey: AWS_SECRET_ACCESS_KEY },
  });
  return {
    async invokeModel({ modelId, body, signal }) {
      const res = await client.send(
        new InvokeModelCommand({
          modelId,
          contentType: "application/json",
          accept: "application/json",
          body,
        }),
        { abortSignal: signal },
      );
      return new TextDecoder().decode(res.body);
    },
  };
}

async function defaultGetPhotograph(photographId: string): Promise<PhotographSource | null> {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    return await prisma.photograph.findUnique({
      where: { id: photographId },
      select: { storageKey: true, mimeType: true },
    });
  } finally {
    await prisma.$disconnect();
  }
}

async function defaultStorage(): Promise<StorageClient> {
  const { createS3Storage } = await import("../storage/s3-storage");
  return createS3Storage();
}

function buildRequestBody(imageBase64: string, mimeType: string): string {
  const prompt = buildAnalysisPrompt();
  return JSON.stringify({
    anthropic_version: "bedrock-2023-05-31",
    max_tokens: MAX_OUTPUT_TOKENS,
    system: prompt.system,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mimeType, data: imageBase64 } },
          { type: "text", text: prompt.user },
        ],
      },
    ],
  });
}

/** Pulls the model's text out of the response envelope and parses the JSON object in it. */
export function extractModelJson(responseBody: string): unknown {
  const envelope = JSON.parse(responseBody) as { content?: Array<{ type?: string; text?: string }> };
  const text = envelope.content?.find((c) => typeof c.text === "string")?.text;
  if (!text) throw new Error("empty model response");
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1] : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in model response");
  return JSON.parse(candidate.slice(start, end + 1));
}

class TimeoutSignal extends Error {}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutSignal());
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzePhotograph(
  photographId: string,
  deps: BedrockServiceDeps = {},
): Promise<AnalysisOutput> {
  const modelId = deps.modelId ?? process.env.BEDROCK_MODEL_ID;
  if (!modelId || !modelId.trim()) throw new AnalysisFailedError(SAFE_FAILURE);

  let imageBase64: string;
  let mimeType: string;
  try {
    const photo = await (deps.getPhotograph ?? defaultGetPhotograph)(photographId);
    if (!photo) throw new Error("photograph not found");
    const storage = deps.storage ?? (await defaultStorage());
    const bytes = await storage.getFirstBytes(photo.storageKey, MAX_IMAGE_BYTES);
    if (bytes.length === 0) throw new Error("empty image");
    imageBase64 = Buffer.from(bytes).toString("base64");
    mimeType = photo.mimeType;
  } catch {
    throw new AnalysisFailedError(SAFE_FAILURE);
  }

  let raw: unknown;
  try {
    const bedrock = deps.bedrock ?? createBedrockInvoker();
    const body = buildRequestBody(imageBase64, mimeType);
    const responseBody = await withTimeout(deps.timeoutMs ?? ANALYSIS_TIMEOUT_MS, (signal) =>
      bedrock.invokeModel({ modelId, body, signal }),
    );
    raw = extractModelJson(responseBody);
  } catch (error) {
    throw new AnalysisFailedError(error instanceof TimeoutSignal ? SAFE_TIMEOUT : SAFE_FAILURE);
  }

  const parsed = parseAiResult(raw);
  if (!parsed) throw new AnalysisFailedError(SAFE_INVALID);

  const filtered = filterAiResult(parsed);
  const minQuestions = parsed.nothingDiscernible ? 1 : 3;
  if (
    filtered.description === null ||
    filtered.suggestions.length < 1 ||
    filtered.questions.length < minQuestions
  ) {
    throw new AnalysisFailedError(SAFE_INVALID);
  }

  return {
    result: {
      description: filtered.description,
      visibleText: parsed.visibleText,
      nothingDiscernible: parsed.nothingDiscernible,
      suggestions: filtered.suggestions,
      questions: filtered.questions,
    },
    provenance: {
      modelId,
      promptVersion: PROMPT_VERSION,
      generatedAtUtc: (deps.now ?? (() => new Date()))(),
    },
    discardedCount: filtered.discardedCount,
  };
}
