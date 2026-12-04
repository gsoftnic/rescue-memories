import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { SESSION_TTL_SECONDS, readSessionIdFromCookieHeader } from "./cookie";
import { DuplicateEmailError, InvalidCredentialsError } from "./errors";
import { SignInRateLimiter } from "./rate-limiter";
import { DuplicateEmailStoreError, createPrismaAuthStore, type AuthStore } from "./store";
import { normalizeEmail, validateSignUpInput } from "./validation";

export interface Session {
  id: string;
  userId: string;
  expiresAt: Date;
}

const BCRYPT_COST = 12;

/** bcrypt ignores input beyond 72 bytes; pre-hash so every character of a 128-char password counts. */
function prehash(password: string): string {
  return createHash("sha256").update(password, "utf8").digest("base64");
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(prehash(password), BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(prehash(password), hash);
}

export interface AuthServiceDeps {
  store: AuthStore;
  limiter?: SignInRateLimiter;
  now?: () => number;
  bcryptCost?: number;
}

export function createAuthService(deps: AuthServiceDeps) {
  const { store } = deps;
  const limiter = deps.limiter ?? new SignInRateLimiter();
  const now = deps.now ?? Date.now;
  const cost = deps.bcryptCost ?? BCRYPT_COST;
  const hash = (p: string) => bcrypt.hash(prehash(p), cost);
  // Used to spend equal time when the email is unknown.
  const dummyHash = bcrypt.hashSync(prehash("dummy-password-for-timing"), cost);

  async function startSession(userId: string): Promise<Session> {
    const session: Session = {
      id: randomBytes(32).toString("base64url"),
      userId,
      expiresAt: new Date(now() + SESSION_TTL_SECONDS * 1000),
    };
    await store.createSession(session);
    return session;
  }

  async function signUp(email: string, password: string): Promise<Session> {
    const input = validateSignUpInput(email, password);
    const passwordHash = await hash(input.password);
    try {
      const user = await store.createUser(input.email, passwordHash);
      return await startSession(user.id);
    } catch (e) {
      if (e instanceof DuplicateEmailStoreError) throw new DuplicateEmailError();
      throw e;
    }
  }

  /** Rate limit is checked first; credentials are not evaluated when limited. */
  async function signIn(email: string, password: string, clientAddress: string): Promise<Session> {
    limiter.consume(clientAddress);
    const user =
      typeof email === "string" ? await store.findUserByEmail(normalizeEmail(email)) : null;
    const ok = typeof password === "string" && password.length <= 1024
      ? await bcrypt.compare(prehash(password), user?.passwordHash ?? dummyHash)
      : false;
    if (!user || !ok) throw new InvalidCredentialsError();
    return startSession(user.id);
  }

  async function signOut(sessionId: string): Promise<void> {
    await store.deleteSession(sessionId);
  }

  /** The only source of the acting user identity. */
  async function getSession(req: { headers: Headers }): Promise<{ userId: string } | null> {
    const id = readSessionIdFromCookieHeader(req.headers.get("cookie"));
    if (!id) return null;
    const s = await store.findSession(id);
    if (!s) return null;
    if (s.expiresAt.getTime() <= now()) {
      await store.deleteSession(id);
      return null;
    }
    return { userId: s.userId };
  }

  return { signUp, signIn, signOut, getSession };
}

let defaultService: ReturnType<typeof createAuthService> | undefined;
function svc() {
  defaultService ??= createAuthService({ store: createPrismaAuthStore() });
  return defaultService;
}

export const signUp = (email: string, password: string) => svc().signUp(email, password);
export const signIn = (email: string, password: string, clientAddress: string) =>
  svc().signIn(email, password, clientAddress);
export const signOut = (sessionId: string) => svc().signOut(sessionId);
export const getSession = (req: { headers: Headers }) => svc().getSession(req);
