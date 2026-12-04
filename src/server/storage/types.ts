/**
 * Object storage abstraction. Production uses S3 (`s3-storage.ts`); tests use
 * `InMemoryStorage`. Buckets are private: access is only via short-lived signed URLs.
 */
export interface StorageClient {
  /** Signed PUT URL for a single key. */
  createPresignedPut(args: { key: string; contentType: string; expiresInSeconds: number }): Promise<string>;
  /** Signed GET URL for a single key. */
  createPresignedGet(args: { key: string; expiresInSeconds: number }): Promise<string>;
  /** Object size in bytes, or null when the object does not exist. */
  headObject(key: string): Promise<{ size: number } | null>;
  /** First `length` bytes of the object (fewer if the object is shorter). */
  getFirstBytes(key: string, length: number): Promise<Uint8Array>;
  deleteObject(key: string): Promise<void>;
}

/** In-memory stub for tests. */
export class InMemoryStorage implements StorageClient {
  readonly objects = new Map<string, Uint8Array>();
  readonly presigned: Array<{ method: "PUT" | "GET"; key: string; expiresInSeconds: number }> = [];

  async createPresignedPut(args: { key: string; contentType: string; expiresInSeconds: number }) {
    this.presigned.push({ method: "PUT", key: args.key, expiresInSeconds: args.expiresInSeconds });
    return `memory://put/${args.key}?expires=${args.expiresInSeconds}`;
  }
  async createPresignedGet(args: { key: string; expiresInSeconds: number }) {
    this.presigned.push({ method: "GET", key: args.key, expiresInSeconds: args.expiresInSeconds });
    return `memory://get/${args.key}?expires=${args.expiresInSeconds}`;
  }
  async headObject(key: string) {
    const o = this.objects.get(key);
    return o ? { size: o.length } : null;
  }
  async getFirstBytes(key: string, length: number) {
    const o = this.objects.get(key);
    return o ? o.slice(0, length) : new Uint8Array(0);
  }
  async deleteObject(key: string) {
    this.objects.delete(key);
  }
}
