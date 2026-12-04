import { randomUUID } from "node:crypto";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
}

export class DuplicateEmailStoreError extends Error {}

export interface AuthStore {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  /** Throws DuplicateEmailStoreError when the email is taken. */
  createUser(email: string, passwordHash: string): Promise<UserRecord>;
  createSession(session: SessionRecord): Promise<void>;
  findSession(id: string): Promise<SessionRecord | null>;
  deleteSession(id: string): Promise<void>;
}

/** In-memory store for tests. */
export class InMemoryAuthStore implements AuthStore {
  readonly users = new Map<string, UserRecord>();
  readonly sessions = new Map<string, SessionRecord>();

  async findUserByEmail(email: string) {
    return [...this.users.values()].find((u) => u.email === email) ?? null;
  }
  async createUser(email: string, passwordHash: string) {
    if (await this.findUserByEmail(email)) throw new DuplicateEmailStoreError();
    const user = { id: randomUUID(), email, passwordHash };
    this.users.set(user.id, user);
    return user;
  }
  async createSession(session: SessionRecord) {
    this.sessions.set(session.id, { ...session });
  }
  async findSession(id: string) {
    return this.sessions.get(id) ?? null;
  }
  async deleteSession(id: string) {
    this.sessions.delete(id);
  }
}

/** Prisma-backed store. Prisma is loaded lazily so unit tests need no database. */
export function createPrismaAuthStore(): AuthStore {
  let client: Promise<import("@prisma/client").PrismaClient> | undefined;
  const db = () => {
    client ??= import("@prisma/client").then((m) => {
      const g = globalThis as unknown as { __prisma?: import("@prisma/client").PrismaClient };
      g.__prisma ??= new m.PrismaClient();
      return g.__prisma;
    });
    return client;
  };
  return {
    async findUserByEmail(email) {
      const u = await (await db()).user.findUnique({ where: { email } });
      return u && { id: u.id, email: u.email, passwordHash: u.passwordHash };
    },
    async createUser(email, passwordHash) {
      try {
        const u = await (await db()).user.create({ data: { email, passwordHash } });
        return { id: u.id, email: u.email, passwordHash: u.passwordHash };
      } catch (e) {
        if ((e as { code?: string }).code === "P2002") throw new DuplicateEmailStoreError();
        throw e;
      }
    },
    async createSession(s) {
      await (await db()).session.create({ data: { id: s.id, userId: s.userId, expiresAt: s.expiresAt } });
    },
    async findSession(id) {
      const s = await (await db()).session.findUnique({ where: { id } });
      return s && { id: s.id, userId: s.userId, expiresAt: s.expiresAt };
    },
    async deleteSession(id) {
      await (await db()).session.deleteMany({ where: { id } });
    },
  };
}
