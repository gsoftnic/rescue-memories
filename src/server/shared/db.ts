import { PrismaClient } from "@prisma/client";

/** Shared Prisma client singleton (reused across dev hot reloads; same global the auth store uses). */
const g = globalThis as unknown as { __prisma?: PrismaClient };

export const db: PrismaClient = (g.__prisma ??= new PrismaClient());
