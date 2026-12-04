import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadEnv } from "./env";

const valid = {
  DATABASE_URL: "mysql://u:p@localhost:3306/db",
  SESSION_SECRET: "x".repeat(32),
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "id",
  AWS_SECRET_ACCESS_KEY: "secret",
  S3_BUCKET_NAME: "bucket",
  BEDROCK_MODEL_ID: "model",
};

describe("loadEnv", () => {
  it("accepts a complete environment and defaults SEED_DEMO_DATA to false", () => {
    expect(loadEnv(valid).SEED_DEMO_DATA).toBe("false");
  });

  it("rejects an environment missing any required variable", () => {
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(valid)), (key) => {
        const env: Record<string, string> = { ...valid };
        delete env[key];
        expect(() => loadEnv(env)).toThrow();
      }),
    );
  });
});

