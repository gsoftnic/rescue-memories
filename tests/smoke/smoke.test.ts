import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/server/auth/cookie";

/** Smoke tests. Requirements 13.7, 13.8, 5.6. Offline by default; live checks are opt-in via env. */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock("@/server/shared/db");
});

describe("security headers on an authenticated page (Req 13.7, 13.8)", () => {
  it("sets robots, CSP, nosniff, referrer policy and HSTS in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { proxy } = await import("@/proxy");
    const req = new NextRequest("https://example.test/altar", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=abc` },
    });
    const res = proxy(req);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("Strict-Transport-Security")).toMatch(/max-age=\d+/);
  });
});

describe("health endpoint (Req 5.6)", () => {
  async function loadWith(queryRaw: () => Promise<unknown>) {
    vi.resetModules();
    vi.doMock("@/server/shared/db", () => ({ db: { $queryRaw: queryRaw } }));
    return import("@/app/api/health/route");
  }

  it("returns 200 ok when the database responds", async () => {
    const { GET } = await loadWith(async () => [{ 1: 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 without internal details when the database fails", async () => {
    const { GET } = await loadWith(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.5:3306");
    });
    const res = await GET();
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "unavailable" });
    expect(text).not.toContain("ECONNREFUSED");
  });
});

describe("S3 storage never makes objects public (Req 13.7)", () => {
  it("source does not reference ACLs", () => {
    const src = readFileSync("src/server/storage/s3-storage.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(src).not.toMatch(/\bACL\b|public-read|x-amz-acl/i);
  });

  it("presigned upload URL carries no ACL parameter", async () => {
    const { createS3Storage } = await import("@/server/storage/s3-storage");
    const storage = createS3Storage({
      region: "us-east-1",
      bucket: "smoke-bucket",
      accessKeyId: "AKIAFAKE",
      secretAccessKey: "fake-secret",
    });
    const url = await storage.createPresignedPut({
      key: "photographs/x.jpg",
      contentType: "image/jpeg",
      expiresInSeconds: 300,
    });
    expect(url.toLowerCase()).not.toContain("acl");
  });
});

const bucket = process.env.SMOKE_S3_BUCKET;
const region = process.env.AWS_REGION;
describe.skipIf(!bucket || !region)("live S3 bucket denies anonymous access (opt-in)", () => {
  const base = `https://${bucket}.s3.${region}.amazonaws.com`;
  it("anonymous GET of an object is 403", async () => {
    const res = await fetch(`${base}/photographs/smoke-probe.jpg`);
    expect(res.status).toBe(403);
  });
  it("anonymous LIST of the bucket is 403", async () => {
    const res = await fetch(`${base}/?list-type=2`);
    expect(res.status).toBe(403);
  });
});

const baseUrl = process.env.SMOKE_BASE_URL?.replace(/\/$/, "");
describe.skipIf(!baseUrl)("live HTTP smoke (opt-in)", () => {
  it("GET /api/health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
  it("sign-in page sends security headers", async () => {
    const res = await fetch(`${baseUrl}/sign-in`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBeTruthy();
  });
});
