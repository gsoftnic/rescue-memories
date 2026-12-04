# Design Document

## Overview

Rescue Memories MVP is a Next.js (App Router) modular monolith. A signed-in User owns exactly one Altar containing Memorials. Each Memorial holds Photographs uploaded directly to a private S3 bucket via signed URLs. A background job analyzes each Photograph with Amazon Bedrock, producing a Photo_Description, Memory_Suggestions, and Contextual_Questions, all stored with Provenance `AI_Generated` and Review_Status `Pending_Review`. The family reviews, edits, rejects, confirms, or answers questions. Only explicit family action changes Provenance to `Family_Confirmed`/`Family_Edited`/`Family_Provided` and Review_Status to `Confirmed`. A pure `Candle_Calculator` derives each Memorial's Candle_State from stored Memory/Suggestion/Job data — never set directly.

This design targets a hackathon timeframe: one Next.js app, one MySQL database (Prisma), one S3 bucket, one Bedrock model, and a lightweight in-process/DB-backed job runner (no separate queue infrastructure), per the tech steering file's "no overengineering" and "no separate queue infrastructure without evaluating the simplest reliable option" directives.

### Goals

- Implement the full user journey: sign up → create altar → create memorial → upload photo → analyze → review → confirm → candle reflects state.
- Enforce ownership checks on every record operation (no IDOR).
- Keep AI provenance strict: nothing becomes "confirmed" without an explicit family action.
- Ship something deployable with Docker on a single VPS within the hackathon window.

### Non-Goals (per requirements.md Scope)

Audio upload/transcription, social/sharing features, payments, multi-user collaboration, AI image restoration, voice features, chat-with-deceased simulation.

## Architecture

### High-level structure

```mermaid
graph TD
  Browser["Browser (React / Next.js App Router)"]
  NextServer["Next.js Server (Route Handlers / Server Actions)"]
  Auth["Auth Module (session cookie)"]
  Altars["Altars Module"]
  Memorials["Memorials Module"]
  Media["Media Module (signed URLs)"]
  AIProc["AI Processing Module"]
  Memories["Memories Module"]
  Candle["Candle Module (pure calculator)"]
  Deletion["Deletion Module"]
  JobRunner["Job Runner (polling worker, in-process)"]
  DB[(MySQL via Prisma)]
  S3[(Amazon S3 - private bucket)]
  Bedrock[(Amazon Bedrock - vision model)]

  Browser -->|HTTPS, session cookie| NextServer
  NextServer --> Auth
  NextServer --> Altars
  NextServer --> Memorials
  NextServer --> Media
  NextServer --> Memories
  NextServer --> Candle
  NextServer --> Deletion
  Altars --> DB
  Memorials --> DB
  Memories --> DB
  Media -->|signed PUT/GET URLs| S3
  Browser -->|direct upload/download via signed URL| S3
  JobRunner --> AIProc
  AIProc -->|InvokeModel| Bedrock
  AIProc --> DB
  JobRunner --> DB
  Candle --> DB
```

### Why a modular monolith

The tech steering file mandates a single Next.js application organized by domain modules, no microservices, no Kubernetes. All domain modules (Auth, Altars, Memorials, Memories, Media, AI Processing, Questions, Privacy, Storage) live in one codebase under `src/server/<domain>` with Prisma as the only persistence layer.

### Background processing without new infrastructure

Given the hackathon timeframe, Processing_Jobs are rows in MySQL (`ProcessingJob` table) with status `Pending | Processing | Completed | Failed`. A single lightweight **job runner** — a Node.js `setInterval`-based poller started once per server process — picks up `Pending` jobs, marks them `Processing`, calls the AI Service, and writes the result. This satisfies Requirement 6 (background execution, status tracking, retry, idempotency) without introducing Redis/SQS/BullMQ. For local dev and the VPS Docker deployment, the poller runs inside the same Next.js server process (a Node `setInterval` started from a server-only module loaded once at boot), avoiding a second container. This is the simplest option that satisfies "outside the interactive request" (6.1) because the HTTP request that creates the job returns immediately after an INSERT; the poller picks it up on its own cycle (polling interval 2 seconds).

Trade-off accepted: if the process restarts while a job is `Processing`, that job can remain stuck. Mitigated by a startup sweep that resets any job stuck in `Processing` for more than 90 seconds back to `Pending` (reusing the retry-count mechanism), and by the user-initiated retry control (6.8) as a manual fallback.

### Request flow: upload → analyze → review → confirm

```mermaid
sequenceDiagram
  actor U as User
  participant App as Next.js Server
  participant S3 as S3 (private)
  participant DB as MySQL
  participant JR as Job Runner
  participant AI as AI Service / Bedrock

  U->>App: POST /api/media/sign-upload (memorialId, mime, size)
  App->>DB: verify Memorial ownership
  App->>S3: request presigned PUT URL
  App-->>U: signed URL (<=300s), Photograph row (status=Uploading)
  U->>S3: PUT file directly
  U->>App: POST /api/media/complete (photographId)
  App->>S3: HEAD object (size), download first bytes for signature check
  App->>DB: validate + set status=Available, create ProcessingJob(Pending)
  loop every 2s
    JR->>DB: SELECT next Pending job
    JR->>DB: UPDATE status=Processing
    JR->>AI: InvokeModel(image, prompt)
    AI-->>JR: structured JSON (validated)
    JR->>DB: store Description/Suggestions/Questions, status=Completed
  end
  U->>App: GET /memorials/:id (poll or revalidate)
  App->>DB: read job + memory state
  App-->>U: render "Awaiting family review"
  U->>App: POST confirm/edit/reject suggestion
  App->>DB: ownership check, update Provenance/Review_Status
  App->>DB: recompute Candle_State (derived, not stored as source of truth beyond cache)
  App-->>U: updated candle + memory card
```

## Components and Interfaces

All server logic lives under `src/server/<domain>/`. Each domain exposes a **service** (plain TypeScript functions, no classes required) consumed only by Next.js Route Handlers / Server Actions. UI never talks to Prisma directly.

### Auth Module (`src/server/auth`)

- `signUp(email, password): Promise<Session>` — validates email/password (Req 2.1, 2.11), hashes with `bcrypt` (or `argon2`), creates `User` + session.
- `signIn(email, password): Promise<Session>` — constant-shape error on bad credentials (2.4); rate-limited (2.9).
- `signOut(sessionId): Promise<void>` — invalidates server-side session row and clears cookie (2.6).
- `getSession(req): Promise<{ userId: string } | null>` — reads HTTP-only cookie, looks up session in DB; every protected route handler calls this first and derives `userId` **only** from here (2.10).
- Session storage: a `Session` table (id, userId, expiresAt) referenced by an HTTP-only, `Secure`, `SameSite=Lax` cookie holding only the session id — never a JWT with embedded claims the client could forge expectations around.

### Altars Module (`src/server/altars`)

- `createAltar(userId, name)` — enforces one-altar-per-user (3.10) via a unique constraint on `Altar.ownerId` plus an application-level pre-check.
- `getAltarForUser(userId)` — 404-shaped "not found" if missing, never distinguishes "not yours" from "doesn't exist" (3.7).
- `renameAltar(userId, altarId, name)`.
- Validation: name 1–80 chars, trimmed non-whitespace (3.9).

### Memorials Module (`src/server/memorials`)

- `createMemorial(userId, altarId, { name, birthDate?, deathDate?, portraitPhotographId? })` — validates name length (4.2), date ordering (4.4), no-future-dates (4.5).
- `updateMemorial(...)`, `setPortrait(...)`.
- `deleteMemorial(userId, memorialId)` — delegates to Deletion Module; wraps in a DB transaction so partial failure leaves data unchanged (4.12).
- Every read/write starts with `requireOwnedMemorial(userId, memorialId)` which throws a `NotFoundError` (mapped to HTTP 404) if the memorial doesn't exist or isn't owned by `userId` (4.10, 13.1–13.3).

### Media Module (`src/server/media`)

- `createUploadUrl(userId, memorialId, { mime, size }): { url, photographId, expiresAt }` — ownership check first (5.2); validates declared mime/size against allow-list before issuing URL (5.3); signed PUT URL TTL ≤ 300s (5.1).
- `completeUpload(userId, photographId): { status }` — server-side re-validation: fetch object metadata (size) + first bytes (magic-byte signature check via a small sniffing table for JPEG/PNG/WebP), compare against declared MIME and extension; all four must agree or the object is deleted from S3 and status becomes `Rejected` with a named failed check (5.4, 5.5).
- `createDownloadUrl(userId, photographId): { url }` — ownership check (5.7, 5.8), TTL ≤ 900s.
- S3 bucket policy denies all public/anonymous access (5.6); bucket is never configured for static website hosting or public ACLs.
- Implementation note: uses the AWS SDK v3 `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, credentials from environment variables only, server-side (6.13, 13.10).

### AI Processing Module (`src/server/ai-processing`)

Split into two collaborating pieces:

- **Job Service** (`jobs.ts`): `enqueueJob(photographId)` (rejects if an active job already exists for that photo — 6.14), `claimNextPendingJob()`, `markProcessing`, `markCompleted`, `markFailed`, `scheduleRetry` (exponential-ish backoff within 5–30s window, cap 3 auto-retries — 6.7), `retryJob(userId, jobId)` for manual retry (6.8, bypasses retry-count cap).
- **AI Service** (`bedrock.ts`): `analyzePhotograph(photographId): AnalysisResult` — downloads the image via an internal S3 GET (server-side, not a signed URL), builds a constrained prompt (archivist role, no biographical invention, no naming unless legible text, uncertainty wording — Req 7, Req 15.1–15.3), calls Bedrock `InvokeModel`, parses the JSON response, and **validates it against a Zod schema** before anything is persisted (7.3, 7.4). On schema failure or timeout (60s), throws a typed error that the Job Service turns into `Failed` with no partial writes (6.5, 6.6, 7.12).
- Post-validation **content filter**: strips any item containing first-person speech, dialogue, or a named person not legible in the photo, discarding only the offending item and keeping the rest (15.9).
- Every stored AI result also stores `{ modelId, promptVersion, generatedAtUtc }`; if any of the three cannot be captured, nothing is stored (15.10, 15.12).
- The Job Runner (poller described above) is the only caller of `claimNextPendingJob` / `analyzePhotograph`, keeping Bedrock credentials entirely server-side (6.13, 7.11 — no PII such as email sent to Bedrock).

### Memories Module (`src/server/memories`)

- `confirmSuggestion(userId, suggestionId)` → creates a `Memory` with `Provenance=Family_Confirmed`, `Review_Status=Confirmed`, keeps the suggestion's original text (9.2).
- `editSuggestion(userId, suggestionId, text)` → stores edited text, `Provenance=Family_Edited`, `Review_Status=Pending_Review`, preserves original AI text (9.3).
- `confirmEdited(userId, memoryId)` → `Provenance=Family_Confirmed`, `Review_Status=Confirmed` (9.4).
- `rejectSuggestion(userId, suggestionId)` / `restoreSuggestion(userId, suggestionId)` (9.5, 9.6).
- `addFamilyMemory(userId, memorialId, text, photographId?)` → `Provenance=Family_Provided`, `Review_Status=Pending_Review` (9.7).
- `answerQuestion(userId, questionId, answer)` / `skipQuestion(userId, questionId)` (8.3–8.5).
- All mutating functions write an append-only `MemoryVersion` row before changing the live `Memory` row, so edit history is never lost (10.10).
- Every function starts with an ownership check resolving through `Memorial → Altar → User` and throws the same `NotFoundError` used elsewhere (9.14).

### Candle Module (`src/server/candle`)

- `calculateCandleState(memorialId): 'Unlit' | 'Pale_Flame' | 'Golden_Flame'` — a **pure function** of three read-only queries (pending suggestions count, active-job count, confirmed-memory count). No writes. Deterministic given the same data (11.1, 11.5).
- Precedence, evaluated in order: Pale_Flame if `pendingSuggestions > 0 OR activeJobs > 0`; else Golden_Flame if `confirmedMemories > 0`; else Unlit (11.2–11.4).
- Called on-demand wherever a Candle_State is rendered (niche list, memorial header) so both displays are always consistent by construction (11.8) — there is no separate stored "candle state" column to drift out of sync.

### Deletion Module (`src/server/deletion`)

- `deleteMemorial(userId, memorialId)` — DB transaction deletes Memories/MemoryVersions/Suggestions/Questions/Jobs, then deletes S3 objects, then deletes the Memorial row; if the S3 phase fails, the DB transaction has not yet committed the Memorial row removal, so data is retained unchanged (4.12 — implemented by doing S3 deletes *before* the final DB commit, inside a compensating sequence, see Error Handling).
- `deleteAltar(userId, altarId)` — same pattern at Altar scope (14.2, 14.3, 14.6), plus cancelling in-flight jobs (set to `Failed` with reason "cancelled").
- `deletePhotograph(userId, photographId)` — deletes object + jobs + unconfirmed suggestions; if a Family_Confirmed Memory derives from it, caller must pass an explicit `keepOrphanedMemory: boolean` decision collected from the user (14.7, 14.8).
- `deleteAccount(userId)` — deletes User → cascades through Altar deletion → row removal.
- Failed S3 deletes are recorded in a `MediaDeletionRetry` table and retried by the same job-runner poller every 60s, up to 5 attempts (14.4, 14.5).

### Candle/Media/Memory UI composition (App Router)

- `app/(public)/page.tsx` — landing page (Req 1.1–1.2).
- `app/(app)/altar/page.tsx` — altar/niches (Req 3).
- `app/(app)/memorials/[id]/page.tsx` — memorial header + photographs + memories (Req 4, 9, 10, 12).
- `app/(app)/memorials/[id]/photographs/[photoId]/review/page.tsx` — review screen (Req 9).
- Server Components fetch via the domain services directly (same process, no internal HTTP hop); Client Components handle interactive review actions through Server Actions, which re-run the same ownership-checked service functions — so there is exactly one authorization code path for both SSR reads and mutations.

## Data Models

Prisma schema (MySQL). All IDs are `cuid()`. All tables have `createdAt`/`updatedAt` (18.4). Foreign keys are explicit with `onDelete: Cascade` where the child has no independent lifecycle, and indexes exist on every owner/lookup column (18.1).

```prisma
model User {
  id           String   @id @default(cuid())
  email        String   @unique
  passwordHash String
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  altar        Altar?
  sessions     Session[]
}

model Session {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  expiresAt DateTime
  createdAt DateTime @default(now())
  @@index([userId])
}

model Altar {
  id        String     @id @default(cuid())
  ownerId   String     @unique // enforces one altar per user
  owner     User       @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  name      String
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt
  memorials Memorial[]
}

model Memorial {
  id          String        @id @default(cuid())
  altarId     String
  altar       Altar         @relation(fields: [altarId], references: [id], onDelete: Cascade)
  name        String
  birthDate   DateTime?
  deathDate   DateTime?
  portraitId  String?       @unique
  portrait    Photograph?   @relation("MemorialPortrait", fields: [portraitId], references: [id])
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  photographs Photograph[]  @relation("MemorialPhotographs")
  memories    Memory[]
  questions   ContextualQuestion[]
  @@index([altarId])
}

model Photograph {
  id            String         @id @default(cuid())
  memorialId    String
  memorial      Memorial       @relation("MemorialPhotographs", fields: [memorialId], references: [id], onDelete: Cascade)
  memorialPortraitOf Memorial? @relation("MemorialPortrait")
  storageKey    String         @db.VarChar(1024)
  mimeType      String
  sizeBytes     Int
  status        UploadStatus   @default(UPLOADING) // UPLOADING | AVAILABLE | REJECTED
  rejectedReason String?
  createdAt     DateTime       @default(now())
  updatedAt     DateTime       @updatedAt
  jobs          ProcessingJob[]
  memories      Memory[]
  suggestions   MemorySuggestion[]
  questions     ContextualQuestion[]
  @@index([memorialId])
}

enum UploadStatus {
  UPLOADING
  AVAILABLE
  REJECTED
}

model ProcessingJob {
  id            String      @id @default(cuid())
  photographId  String
  photograph    Photograph  @relation(fields: [photographId], references: [id], onDelete: Cascade)
  status        JobStatus   @default(PENDING) // PENDING | PROCESSING | COMPLETED | FAILED
  errorMessage  String?     @db.VarChar(500)
  retryCount    Int         @default(0)
  createdAt     DateTime    @default(now())
  completedAt   DateTime?
  @@index([photographId])
  @@index([status])
}

enum JobStatus {
  PENDING
  PROCESSING
  COMPLETED
  FAILED
}

model MemorySuggestion {
  id            String       @id @default(cuid())
  photographId  String
  photograph    Photograph   @relation(fields: [photographId], references: [id], onDelete: Cascade)
  processingJobId String?
  text          String       @db.VarChar(300)
  reviewStatus  ReviewStatus @default(PENDING_REVIEW) // PENDING_REVIEW | REJECTED (never CONFIRMED in place; confirming creates a Memory)
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt
  @@index([photographId])
}

model ContextualQuestion {
  id            String       @id @default(cuid())
  memorialId    String
  memorial      Memorial     @relation(fields: [memorialId], references: [id], onDelete: Cascade)
  photographId  String
  photograph    Photograph   @relation(fields: [photographId], references: [id], onDelete: Cascade)
  text          String       @db.VarChar(200)
  status        QuestionStatus @default(OPEN) // OPEN | SKIPPED | ANSWERED
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt
  @@index([memorialId])
  @@index([photographId])
}

enum QuestionStatus {
  OPEN
  SKIPPED
  ANSWERED
}

model Memory {
  id                String        @id @default(cuid())
  memorialId        String
  memorial          Memorial      @relation(fields: [memorialId], references: [id], onDelete: Cascade)
  photographId      String?
  photograph        Photograph?   @relation(fields: [photographId], references: [id])
  sourceQuestionId  String?
  processingJobId   String?
  text              String        @db.VarChar(5000)
  provenance        Provenance    // AI_GENERATED | FAMILY_PROVIDED | FAMILY_EDITED | FAMILY_CONFIRMED
  reviewStatus      ReviewStatus  @default(PENDING_REVIEW) // PENDING_REVIEW | CONFIRMED | REJECTED
  originalAiText    String?       @db.VarChar(5000) // preserved when provenance becomes FAMILY_EDITED
  aiModelId         String?
  aiPromptVersion   String?
  aiGeneratedAtUtc  DateTime?
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt
  versions          MemoryVersion[]
  @@index([memorialId])
  @@index([photographId])
}

enum Provenance {
  AI_GENERATED
  FAMILY_PROVIDED
  FAMILY_EDITED
  FAMILY_CONFIRMED
}

enum ReviewStatus {
  PENDING_REVIEW
  CONFIRMED
  REJECTED
}

model MemoryVersion {
  id          String     @id @default(cuid())
  memoryId    String
  memory      Memory     @relation(fields: [memoryId], references: [id], onDelete: Cascade)
  text        String     @db.VarChar(5000)
  provenance  Provenance
  createdAt   DateTime   @default(now())
  @@index([memoryId])
}

model MediaDeletionRetry {
  id          String   @id @default(cuid())
  storageKey  String   @db.VarChar(1024)
  altarId     String?
  attempts    Int      @default(0)
  lastAttempt DateTime?
  createdAt   DateTime @default(now())
}
```

**Notes on modeling decisions:**

- `MemorySuggestion.reviewStatus` never stores `CONFIRMED`: confirming a suggestion *creates* a `Memory` row (9.2) rather than mutating the suggestion in place, which keeps "the original AI text unchanged" (9.2, 9.3) trivially true — the suggestion row is immutable once created except for `reviewStatus` transitioning between `PENDING_REVIEW` and `REJECTED`.
- `Memory.originalAiText` plus `MemoryVersion` together satisfy both "retain the original AI suggestion text" (9.3, 10.5) and "retain every prior version" (10.10).
- `Photograph.status` plus `ProcessingJob.status` plus suggestion/memory review states are the only source of truth for the `Processing_State_Label` precedence table (Req 12.2) — there is no separate stored label.
- No `CandleState` column exists anywhere: Requirement 11.12 ("no control that sets Candle_State directly") is satisfied structurally, not just by omitting a UI control.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the acceptance-criteria prework analysis, then reflected on to merge overlapping cases (for example, the three Candle_State precedence clauses 11.2–11.4 are one decision-table property rather than three separate ones; the reject/restore clauses 9.5–9.6 combine a preservation property with a round-trip property; the non-interference clauses 9.13/9.15 merge into one property).

### Property 1: Candle state follows the precedence oracle

For all non-negative integers `pendingSuggestions`, `activeJobs`, and `confirmedMemories` describing a Memorial's stored data, `calculateCandleState` returns `Pale_Flame` if `pendingSuggestions > 0 OR activeJobs > 0`; otherwise returns `Golden_Flame` if `confirmedMemories > 0`; otherwise returns `Unlit` — matching a simple reference oracle implementing that same decision table.

**Validates: Requirements 11.2, 11.3, 11.4**

### Property 2: Candle calculation is deterministic and read-only

For any stored Memorial data snapshot, calling `calculateCandleState` any number of times in any order returns the same result every time, and no call modifies the underlying stored Memory, Memory_Suggestion, or Processing_Job data.

**Validates: Requirements 11.1, 11.5, 11.8**

### Property 3: Confirming a suggestion preserves its text

For any Memory_Suggestion with Review_Status Pending_Review and any valid suggestion text, confirming it creates a Memory whose text equals the original suggestion text, with Provenance Family_Confirmed and Review_Status Confirmed, and leaves the original suggestion's stored text unchanged.

**Validates: Requirements 9.2**

### Property 4: Editing a suggestion preserves the original AI text

For any Memory_Suggestion and any valid edited text (1–5000 characters), saving the edit stores the edited text with Provenance Family_Edited and Review_Status Pending_Review, while the original AI-generated text remains retrievable unchanged.

**Validates: Requirements 9.3**

### Property 5: Rejection preserves content and sets Rejected

For any Memory_Suggestion with Review_Status Pending_Review, rejecting it sets Review_Status to Rejected while leaving its text and Provenance unchanged.

**Validates: Requirements 9.5**

### Property 6: Reject-then-restore round trip

For any Memory_Suggestion, rejecting it and then restoring it results in Review_Status Pending_Review with text and Provenance identical to the suggestion's state before the reject.

**Validates: Requirements 9.6**

### Property 7: Non-targeted Memories are immune to unrelated operations

For any set of Memories on a Memorial where at least one has Provenance Family_Provided, Family_Edited, or Family_Confirmed, applying any sequence of operations that target *other* Memories, Suggestions, or Questions (including a reanalysis that appends new AI_Generated items) never changes the Provenance, Review_Status, or text of the untouched Memory.

**Validates: Requirements 9.13, 9.15**

### Property 8: updatedAt is never before createdAt and moves forward with edits

For any Memory subjected to any sequence of valid edits, `updatedAt` is always greater than or equal to `createdAt`, and after each successful edit `updatedAt` is greater than or equal to its value before that edit.

**Validates: Requirements 10.1**

### Property 9: Version history is append-only

For any Memory subjected to any sequence of valid edits, the set of `MemoryVersion` rows recorded before an edit remains a subset of the `MemoryVersion` rows recorded after the edit — no prior version's text, Provenance, or timestamp is ever removed or altered.

**Validates: Requirements 10.10**

### Property 10: Cross-user access is always denied identically

For any two distinct Users A and B and any record (Altar, Memorial, Photograph, Memory, Memory_Suggestion, Contextual_Question, or Processing_Job) owned by B, a request from A to read or write that record is denied with the same response regardless of whether the request's input payload is valid or invalid, and the record is left unchanged.

**Validates: Requirements 13.1, 13.3, 18.9**

### Property 11: Non-owned and nonexistent records return identical responses

For any record id that either belongs to a different User or does not exist at all, the HTTP response status and body are structurally identical between the two cases, revealing no information about which case occurred.

**Validates: Requirements 3.7, 13.2**

### Property 12: Upload validation is all-or-nothing across four checks

For any generated file buffer with a claimed MIME type, a claimed file extension, an actual byte size, and actual magic bytes (each independently chosen, including mismatched and disguised combinations), the Photograph is marked Available if and only if size is within (0, 10 MB], and the claimed MIME type, claimed extension, and actual magic bytes all agree on one of JPEG, PNG, or WebP; otherwise it is marked Rejected and never Available.

**Validates: Requirements 5.3, 5.4, 18.9**

### Property 13: Original media is byte-identical and immune to AI processing

For any uploaded byte buffer accepted as Available, reading back the stored Original_Media — both immediately after upload and after any number of AI analysis runs against that Photograph — returns a byte sequence identical to the originally uploaded buffer.

**Validates: Requirements 5.9**

### Property 14: Processing jobs are idempotent

For any Photograph and any valid AI analysis result, executing the job-completion logic for the same Processing_Job twice (simulating a duplicate trigger) leaves the stored Photo_Description, Memory_Suggestions, and Contextual_Questions identical to running it once, with no duplicated rows.

**Validates: Requirements 6.9**

### Property 15: AI result storage is all-or-nothing under schema validation

For any candidate AI model response (some conforming to the typed schema with description/suggestion/question counts and lengths within bounds, some violating it by missing fields, wrong types, or out-of-bound counts or lengths), the AI_Service either stores a complete, fully schema-conforming result or stores nothing at all — never a partial result.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2**

### Property 16: The unsafe-content filter removes exactly the tainted items

For any generated batch of candidate AI items where each item is independently marked as "clean" or "tainted" (containing a first-person statement, dialogue, or a named person not legible in the photograph), the filtered output set equals exactly the clean subset, and the number of discarded items equals the number of tainted items.

**Validates: Requirements 15.9**

## Error Handling

### Error taxonomy

All server errors are mapped to one of a small set of typed errors before reaching the HTTP layer, so every route handler applies the same translation and never leaks internals (12.9, 13.4):

| Error type | HTTP status | Client-visible message shape |
|---|---|---|
| `NotFoundError` (unowned or nonexistent record) | 404 | identical generic "not found" body, no record data (3.7, 13.1–13.3) |
| `ValidationError` (field-level) | 400 | `{ errorType: "validation", field, message }` — same shape for every field (9.10, 13.4) |
| `UnauthenticatedError` | 401 | empty body, redirect on page routes (2.7, 2.8) |
| `RateLimitedError` | 429 | `{ errorType: "rate_limited", retryAfterSeconds }` (2.9, 13.9) |
| `UploadRejectedError` | 200 (status field on resource) | `{ status: "Rejected", reason: "<named check>" }` (5.5) |
| `AnalysisFailedError` | surfaced via job status, not HTTP error | ProcessingJob.status = Failed, errorMessage ≤ 500 chars, no stack trace (6.5, 6.6, 7.12, 12.9) |
| `ConflictError` (e.g., duplicate active job, duplicate altar) | 409 | `{ errorType: "conflict", message }` (6.14, 3.10) |
| Unexpected/internal error | 500 | generic "something went wrong" message, full detail logged server-side only, never to the client or to logs containing media/memory content (13.6) |

A single `toHttpResponse(error)` helper in `src/server/shared/errors.ts` performs this mapping once; route handlers never hand-construct error JSON, which keeps the "same response structure for all validation errors" guarantee (13.4) and the "identical 404" guarantee (13.2) enforced by construction rather than by convention.

### Upload failure handling

- Interrupted upload: Photograph stays `Uploading` (never silently becomes `Available`); UI shows a respectful retry message (5.14).
- Failed validation on completion: delete the S3 object, set `Rejected` with the first failed check name, never create a Processing_Job for it (5.5, 5.12).

### AI/job failure handling

- Timeout (60s) or Bedrock error: job → `Failed`, error message recorded, no partial suggestions/questions/description written (6.5, 7.12).
- Schema-invalid model response: job → `Failed` with "result was invalid" message, nothing stored (6.6, 7.4).
- Auto-retry: up to 3 attempts, 5–30s backoff (6.7); manual retry always available regardless of count, resets error and status to `Pending` (6.8).
- Duplicate job creation attempt while one is active: rejected with `ConflictError`, existing job untouched (6.14).
- Missing AI provenance fields (model id / prompt version / timestamp): result is discarded entirely, user sees "result was not saved," existing Memory content untouched (15.12).

### Deletion failure handling

- Memorial/Altar deletion: DB-side cascade delete (Memories, Suggestions, Questions, Jobs) is attempted inside a transaction; S3 object deletion is attempted next. If S3 deletion fails partway, the failure is recorded in `MediaDeletionRetry` and the responsible row is retried every 60 seconds up to 5 times (14.4); the Altar/Memorial database row itself is only removed after all of its media deletions succeed or are confirmed queued for retry — if the operation cannot complete, the user sees a clear failure message and the existing data is left intact rather than partially deleted (4.12, 14.5).
- After 5 failed retries, the deletion is marked incomplete and surfaced to the user persistently rather than silently abandoned (14.5).

### Candle read failure

If the three underlying counts cannot be read (DB error), the UI keeps the last successfully rendered Candle_State and shows an inline error rather than defaulting to `Unlit` or crashing (11.6).

### Form and network failure handling

- Every mutating form preserves the user's entered text on failure and offers retry with that same text pre-filled (12.10, 9.12).
- Network failures surface an assertive live-region announcement; loading/success surface a polite one (16.10).

## Testing Strategy

### Unit tests (Vitest)

Focused on concrete examples, edge cases, and integration points — not on exhaustive input coverage, since property tests own that:

- Auth: sign-up with duplicate email, weak password, correct password hashing (never storing plaintext), sign-in error message identical for wrong-password vs unknown-email, session cookie attributes, rate-limit trips after 10 attempts.
- Altars/Memorials: one-altar-per-user enforcement, name length boundaries, date-ordering and future-date rejection, empty-state rendering.
- Media: signed URL TTL boundaries (300s upload / 900s download), rejection of a non-owned memorial upload request.
- AI Processing: a representative valid Bedrock response is stored correctly; a 61-second timeout produces `Failed`; three consecutive failures stop auto-retry at the cap while manual retry still works.
- Memories/Questions: skip-then-answer transition, empty/over-length answer rejected with field preserved.
- Deletion: single-photograph deletion with an orphaned confirmed Memory triggers the keep/delete prompt; account deletion removes all rows (verified by count-zero assertions).
- Accessibility-adjacent logic: alt-text selection precedence (caption → description → empty) as a pure function.

Each listed area has at least one passing-input test and one failing-input test, per Requirement 18.8.

### Property-based tests (fast-check, minimum 100 runs each)

Implemented with `fast-check` per the tech steering file. Each test is tagged with a comment referencing its design property, and one property maps to one `fc.assert(fc.property(...))` test:

```ts
// Feature: rescue-memories-mvp, Property 1: Candle state follows the precedence oracle
test("candle state matches precedence oracle", () => {
  fc.assert(
    fc.property(
      fc.nat(), fc.nat(), fc.nat(),
      (pendingSuggestions, activeJobs, confirmedMemories) => {
        const expected =
          pendingSuggestions > 0 || activeJobs > 0 ? "Pale_Flame"
          : confirmedMemories > 0 ? "Golden_Flame"
          : "Unlit";
        expect(
          calculateCandleStateFromCounts({ pendingSuggestions, activeJobs, confirmedMemories })
        ).toBe(expected);
      }
    ),
    { numRuns: 100 }
  );
});
```

Properties 1–2 (Candle) run against a pure function taking counts directly, avoiding a database in the hot loop. Properties 3–9 (Memory/Suggestion lifecycle) and 10–11 (authorization) run against an in-memory repository implementing the same interface as the Prisma-backed one, swapped in for the test, with `fc.record`/`fc.string`/`fc.constantFrom` generators building valid and invalid Memorials, Users, and text. Properties 12 (upload validation) and 15 (AI schema validation) generate structured tuples (`fc.record` of mime/extension/magic-byte/size combinations, and of well-formed vs malformed JSON payload shapes) and run the pure validator/schema functions directly — no real S3 or Bedrock call. Property 13 (byte-identity) generates random `Buffer`s via `fc.uint8Array()` and round-trips them through the storage module backed by an in-memory or local-disk S3 stub. Property 14 (job idempotency) and 16 (content filter) run the pure job-completion/filter functions against generated result sets with duplicate triggers or tainted/clean item markers.

Required by Requirement 18.9, each of the following is covered by one of Properties 1–16 above:
- Candle_State is a pure function of stored data (idempotent) → Property 2.
- AI-originated content never has Provenance Family_Confirmed without an explicit User action → Property 7 (plus Properties 3–4, which show the only path to Family_Confirmed is an explicit confirm/edit-then-confirm action).
- For all users A and B, A cannot read or modify B's records → Property 10.
- For all uploaded files, files failing validation are never marked Available → Property 12.

### Integration / smoke tests

Reserved for the pieces PBT explicitly should not cover (infrastructure, external services, one-time configuration):

- A real (or LocalStack-style) S3 bucket rejects anonymous `GetObject`/`ListObjects` (5.6) — single smoke test.
- A real Bedrock call against a test image returns a response the schema validator accepts — 1–2 example runs, not 100 iterations, since this exercises an external service with high per-call cost.
- Docker Compose brings up the app + MySQL and the health endpoint responds — single smoke test, run in CI before deploy.
- Security headers (CSP, X-Content-Type-Options, Referrer-Policy, HSTS, X-Robots-Tag) present on a sample authenticated page response — example-based header assertions, not property tests, since header presence doesn't vary with input.

### CI gates

Per Requirement 18.10, linting and TypeScript type-checking must pass with zero errors/warnings before a feature is considered complete; per 18.8/18.9, the above unit and property suites must all pass. `npm run lint && npm run typecheck && npm run test -- --run` is the required local/CI command sequence (Vitest run in single-pass mode, not watch mode, in CI).
