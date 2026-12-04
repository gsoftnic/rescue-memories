# Implementation Plan: Rescue Memories MVP

## Overview

The plan uses TypeScript (strict mode), as in the design: Next.js App Router, Prisma/MySQL, S3, Bedrock, Vitest and fast-check. It follows the MVP priority order: altar, memorial, upload, AI analysis, review, provenance, candle, privacy. Task 1 holds the shared foundation that every later task needs. Each later task ends with the feature wired into the UI. Test sub-tasks are optional (`*`) so the core path can ship first. Audio is out of scope.

Hackathon shortcuts, taken from the design:
- The job runner is an in-process `setInterval` poller. There is no queue infrastructure.
- Pure logic (candle calculator, upload validator, AI schema, content filter) is built and tested without a database.
- Lifecycle and authorization property tests run against an in-memory repository that implements the same interface as the Prisma repository.

## Tasks

- [x] 1. Project foundation
  - [x] 1.1 Scaffold the Next.js app and tooling
    - Create Next.js (App Router) with TypeScript `strict: true`, ESLint, Vitest, fast-check, Zod
    - Add `lint`, `typecheck`, and `test` (`vitest --run`) scripts
    - Create domain folders under `src/server/` (auth, altars, memorials, memories, media, ai-processing, questions, privacy, storage, candle, deletion, shared)
    - Add `.env.example` listing every variable read at startup, with placeholders only
    - _Requirements: 18.5, 18.6, 18.10, 13.10_

  - [x] 1.2 Define the Prisma schema and initial migration
    - Implement the schema models and enums from the design (User, Session, Altar, Memorial, Photograph, ProcessingJob, MemorySuggestion, ContextualQuestion, Memory, MemoryVersion, MediaDeletionRetry)
    - Add foreign keys, lookup indexes, and `createdAt`/`updatedAt` on every model
    - Add a description/provenance metadata home for AI results (model id, prompt version, UTC timestamp) on the job or Photograph
    - Generate the migration with `prisma migrate`
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 15.10_

  - [x] 1.3 Build shared server infrastructure
    - Typed errors and `toHttpResponse` in `src/server/shared/errors.ts` (identical 404 body, uniform validation shape, generic 500)
    - Zod validation helpers for lengths and whitespace-only checks
    - Repository interfaces with a Prisma implementation and an in-memory implementation for tests
    - `requireOwnedAltar`, `requireOwnedMemorial`, and `requireOwnedRecord` helpers that resolve through Memorial → Altar → User and throw `NotFoundError`
    - A logger wrapper that never logs photo, memory, or answer content
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.6, 18.11, 3.7_

  - [x] 1.4 Create design tokens, layout shell, and base UI states
    - Tailwind/CSS tokens for the palette (Midnight Indigo, Warm Ivory, Candle Gold used only for remembrance), serif/sans pairing, spacing
    - Mobile-first root layout with header/nav/main/footer landmarks, breadcrumb/back control, and a polite/assertive live-region component
    - Landing page with name, tagline, and sign-up/sign-in actions
    - Not-found page with a link to the Altar, plus loading, error, and empty-state components
    - Reduced-motion handling in the global CSS
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.7, 1.8, 1.9, 16.1, 16.9, 16.10, 17.1, 17.2, 17.3, 12.5, 12.11_

- [x] 2. Digital altar (authentication and altar)
  - [x] 2.1 Implement the Auth service
    - `signUp`, `signIn`, `signOut`, `getSession` in `src/server/auth`
    - Email and password validation, password hashing with argon2 or bcrypt, a `Session` table, and an HTTP-only, Secure, SameSite=Lax cookie (7 days)
    - A generic sign-in error that is identical for unknown email and wrong password, and a duplicate-email error
    - A sign-in rate limiter (10 attempts per 15 minutes per client address, HTTP 429)
    - Derive the acting user only from the session
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.9, 2.10, 2.11_

  - [x] 2.2 Add auth pages, route handlers, and route protection
    - Sign-up and sign-in pages and forms with field-level errors that preserve input
    - Sign-out action
    - Middleware that redirects protected pages to sign-in and returns 401 for protected API routes
    - _Requirements: 2.7, 2.8, 2.11, 1.2, 16.9_

  - [x] 2.3 Implement the Altar service
    - `createAltar` (one per user via the unique `ownerId` and a pre-check), `getAltarForUser`, `renameAltar`
    - Name validation (1–80 characters, not whitespace-only), conflict error for a second Altar
    - No public-visibility option anywhere in the model or API
    - _Requirements: 3.2, 3.5, 3.7, 3.8, 3.9, 3.10_

  - [x] 2.4 Build the Altar UI
    - Create-altar prompt for users with no Altar, retaining input on error
    - Altar page as a sanctuary of niches (portrait or placeholder, name, dates, entry control), with no stats panels
    - A candle label slot on each niche that the candle task fills in later
    - Empty state with a single "create first Memorial" action, plus rename
    - _Requirements: 3.1, 3.3, 3.4, 3.6, 3.9, 12.7, 17.4, 4.8_

  - [x]* 2.5 Write unit tests for auth and altar
    - Passing and failing inputs: password hashing, identical sign-in error, rate limit, duplicate email, one-altar rule, name boundaries
    - _Requirements: 2.2, 2.4, 2.5, 2.9, 3.9, 3.10, 18.8_

- [x] 3. Memorial experience
  - [x] 3.1 Implement the Memorial service
    - `createMemorial`, `updateMemorial`, `setPortrait` (portrait must be a Photograph of the same Memorial)
    - Name 1–100 characters, death date not before birth date, no future dates
    - Ownership check via `requireOwnedMemorial` on every operation
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.10, 13.1_

  - [x] 3.2 Build the Memorial page and forms
    - Create and edit Memorial form with validation messages that preserve input
    - Memorial page header (name in serif, dates, portrait or placeholder) and the Altar name
    - Empty state with an "add first Photograph" action, and a visible "add Photograph" control
    - Portrait selection control
    - _Requirements: 4.1, 4.3, 4.6, 4.8, 4.9, 1.4, 1.6, 16.4_

  - [x]* 3.3 Write unit tests for the Memorial service
    - Name length boundaries, date ordering, future dates, non-owned Memorial returns the 404 shape
    - _Requirements: 4.2, 4.4, 4.5, 4.10_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Photograph upload and recovery workflow
  - [x] 5.1 Implement the pure upload validator
    - Magic-byte sniffing table for JPEG, PNG, WebP
    - A `validateUpload({ size, declaredMime, extension, bytes })` function that passes only if size is in (0, 10,485,760] and MIME, extension, and signature agree on one accepted format, and returns the first failed check by name
    - _Requirements: 5.3, 5.4, 5.5_

  - [x]* 5.2 Write property test for upload validation
    - **Property 12: Upload validation is all-or-nothing across four checks**
    - **Validates: Requirements 5.3, 5.4, 18.9**

  - [x] 5.3 Implement the Media service and route handlers
    - `createUploadUrl` (ownership check first, allow-list check, presigned PUT ≤ 300 s), `completeUpload` (HEAD plus first bytes, run `validateUpload`, delete the object and set Rejected on failure, set Available on success), `createDownloadUrl` (ownership check, ≤ 900 s)
    - On Available, create exactly one Processing_Job; reject duplicates while Pending or Processing with `ConflictError`
    - AWS SDK v3 client with credentials from environment variables, no public access, Original_Media never overwritten
    - _Requirements: 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.12, 6.14, 13.11_

  - [x]* 5.4 Write property test for original media integrity
    - **Property 13: Original media is byte-identical and immune to AI processing**
    - Use an in-memory or local-disk storage stub behind the storage module interface
    - **Validates: Requirements 5.9**

  - [x] 5.5 Build the upload UI
    - Plain-language notice that the photograph is sent to an AI service, shown before the file control is enabled on a first upload
    - File input allowing camera or library on mobile, direct PUT to the signed URL, then the complete call
    - "Uploading" label with no percentage, a respectful interrupted-upload message with retry, and a named rejection reason
    - Photograph grid on the Memorial page with aspect-ratio-preserving images via download signed URLs
    - _Requirements: 13.12, 5.11, 5.13, 5.14, 5.5, 16.13, 12.9, 12.10_

  - [x]* 5.6 Write unit tests for the Media service
    - Signed URL TTL limits, non-owned Memorial refused, rejected upload creates no job, one job per Available photograph
    - _Requirements: 5.1, 5.2, 5.5, 5.7, 5.8, 5.12_

- [x] 6. AI photo analysis
  - [x] 6.1 Implement the AI result schema, prompt, and safety filter (pure)
    - Zod schema: description 1–1500 characters, 1–5 suggestions of 1–300, 3–6 questions of ≤ 200 ending in "?", with a visible-text marker; the "nothing discernible" case allows 1–3 questions
    - Versioned archivist system prompt (no naming, no invented facts, uncertainty wording, no dialogue or first-person speech) with no user identifiers
    - Content filter that discards each item containing first-person speech, dialogue, or an illegible named person and keeps the rest
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 7.6, 7.8, 7.9, 7.10, 7.11, 8.1, 8.2, 15.1, 15.2, 15.3, 15.9_

  - [x]* 6.2 Write property test for schema all-or-nothing storage
    - **Property 15: AI result storage is all-or-nothing under schema validation**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2**

  - [x]* 6.3 Write property test for the unsafe-content filter
    - **Property 16: The unsafe-content filter removes exactly the tainted items**
    - **Validates: Requirements 15.9**

  - [x] 6.4 Implement the Job service and atomic result storage
    - `enqueueJob`, `claimNextPendingJob`, `markProcessing`, `markCompleted`, `markFailed`, `scheduleRetry` (5–30 s delay, up to 3 automatic retries), `retryJob` (user retry, always allowed, clears the error)
    - `completeJob` stores the description, suggestions, and questions in a single transaction as AI_Generated / Pending_Review, with model id, prompt version, and UTC timestamp, and is idempotent per job
    - Failures store nothing, and the error message is capped at 500 characters
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.7, 9.15, 15.8, 15.10, 15.12_

  - [x]* 6.5 Write property test for job idempotency
    - **Property 14: Processing jobs are idempotent**
    - **Validates: Requirements 6.9**

  - [x] 6.6 Implement the Bedrock AI Service
    - `analyzePhotograph(photographId)` reads the image server-side from S3 and calls Bedrock `InvokeModel` with a 60-second timeout
    - Parse and validate with the schema, apply the safety filter, and attach provenance metadata
    - On error, timeout, or an invalid result, throw a typed `AnalysisFailedError` with a user-safe message; credentials stay server-side
    - Exclude email and user ids from the request
    - _Requirements: 6.5, 6.6, 6.13, 7.3, 7.4, 7.11, 7.12, 15.1, 15.10_

  - [x] 6.7 Implement the Job Runner and retry endpoint
    - Server-only module started once per process with a 2-second `setInterval` poller that claims jobs, runs `analyzePhotograph`, and completes or fails them
    - Startup sweep that resets jobs stuck in Processing for more than 90 seconds
    - A retry route handler with ownership check
    - Creating a job returns without waiting for the AI result
    - _Requirements: 6.1, 6.3, 6.7, 6.8, 6.14_

  - [x] 6.8 Add processing state labels and live status UI
    - A pure `getProcessingStateLabel` function that implements the precedence table
    - Photograph cards that show the label with no percentage and poll the status every 2–4 s without a page reload
    - A "Failed" state with a plain-language explanation (no codes or service names) and a retry control
    - Fade-in of the Photo_Description (200–800 ms, instant under reduced motion)
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 6.10, 6.11, 6.12, 12.11_

  - [x]* 6.9 Write unit tests for the Job service
    - Pending → Processing → Completed/Failed transitions, a failure that stores no partial results, retry cap at 3 with manual retry still working, a duplicate active job rejected, and label precedence cases
    - _Requirements: 6.2, 6.5, 6.7, 6.8, 6.14, 12.2_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Family review and confirmation
  - [x] 8.1 Implement the Memory service
    - `confirmSuggestion` (creates a Family_Confirmed / Confirmed Memory, original text unchanged), `editSuggestion` (Family_Edited / Pending_Review, original AI text kept), `confirmEdited`, `rejectSuggestion`, `restoreSuggestion`, `addFamilyMemory` (Family_Provided / Pending_Review), `confirmFamilyMemory`
    - Append a `MemoryVersion` row before every change
    - Text length 1–5000, ownership check on every function, and no status change without an explicit call
    - Reanalysis only adds new AI items and never touches family-authored Memories
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.13, 9.14, 9.15, 10.1, 10.2, 10.10, 10.11_

  - [x]* 8.2 Write property test for confirming a suggestion
    - **Property 3: Confirming a suggestion preserves its text**
    - **Validates: Requirements 9.2**

  - [x]* 8.3 Write property test for editing a suggestion
    - **Property 4: Editing a suggestion preserves the original AI text**
    - **Validates: Requirements 9.3**

  - [x]* 8.4 Write property test for rejection
    - **Property 5: Rejection preserves content and sets Rejected**
    - **Validates: Requirements 9.5**

  - [x]* 8.5 Write property test for reject-then-restore
    - **Property 6: Reject-then-restore round trip**
    - **Validates: Requirements 9.6**

  - [x]* 8.6 Write property test for non-targeted Memory immunity
    - **Property 7: Non-targeted Memories are immune to unrelated operations**
    - **Validates: Requirements 9.13, 9.15**

  - [x]* 8.7 Write property test for timestamps
    - **Property 8: updatedAt is never before createdAt and moves forward with edits**
    - **Validates: Requirements 10.1**

  - [x]* 8.8 Write property test for append-only version history
    - **Property 9: Version history is append-only**
    - **Validates: Requirements 10.10**

  - [x] 8.9 Implement the Contextual Question service
    - `answerQuestion` (1–2000 characters, stores a Family_Provided Memory linked to the question and Photograph), `skipQuestion`, and answering a Skipped question clears the Skipped mark
    - Ownership checks, and failures leave stored data unchanged
    - _Requirements: 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 13.1_

  - [x] 8.10 Build the review UI
    - Review page with the Photograph beside the description, suggestions, and questions, labeled "Awaiting family review"
    - Accept, edit, reject, restore, and confirm actions, plus answer and skip for questions and an "add my own story" form
    - Single-column layout under 768 px, with input preserved on errors and a 10-second timeout that keeps the previous state
    - Memories section and a review link on the Memorial page
    - _Requirements: 9.1, 9.11, 9.12, 8.7, 8.8, 16.14, 12.8, 12.9_

- [x] 9. Visual distinction between AI suggestions and confirmed memories
  - [x] 9.1 Build provenance display components
    - `ProvenanceBadge` with exactly one visible text label per Memory ("AI suggestion", "Family-provided", "Family-edited", "Family-confirmed"), always visible without hover
    - A non-color cue on AI content (dashed border and an "AI-generated" label), confirmed content on the Memory Paper surface with a serif title, and confirmed content shown as primary
    - Memory card with a source Photograph link, an unavailable-photo placeholder, and a "view original" control that shows the AI and edited text together
    - Pure `getPhotoAltText` function (caption, then description, then empty)
    - _Requirements: 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.12, 15.6, 15.7, 15.11, 16.5, 16.6, 16.11_

  - [x]* 9.2 Write unit tests for provenance helpers
    - Alt-text precedence, label-to-provenance mapping, and AI-unconfirmed content excluded from the confirmed list
    - _Requirements: 10.3, 16.5, 16.6, 15.7_

- [x] 10. Candle states
  - [x] 10.1 Implement the Candle calculator
    - Pure `calculateCandleStateFromCounts` and a read-only `calculateCandleState(memorialId)` that reads pending suggestions, active jobs, and Confirmed Memories
    - Precedence: Pale_Flame, then Golden_Flame, then Unlit, with no stored candle column and no setter
    - On a read failure, return an error result so the UI keeps the previous state
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.12, 15.7_

  - [x]* 10.2 Write property test for the precedence oracle
    - **Property 1: Candle state follows the precedence oracle**
    - **Validates: Requirements 11.2, 11.3, 11.4**

  - [x]* 10.3 Write property test for determinism and read-only behavior
    - **Property 2: Candle calculation is deterministic and read-only**
    - **Validates: Requirements 11.1, 11.5, 11.8**

  - [x] 10.4 Wire the candle into the UI
    - Candle component with text labels ("Unlit", "Awaiting review", "Confirmed"), Candle Gold and Soft Amber for Golden and a dimmer, less saturated Pale flame
    - One 300–800 ms fade on a state change (0 ms under reduced motion), no looping animation
    - The same calculation on every niche and in the Memorial header, recomputed after each review action, with an inline error that keeps the previous state if the read fails
    - _Requirements: 11.7, 11.8, 11.9, 11.10, 11.11, 11.6, 12.11, 16.11, 17.5, 17.6_

- [x] 11. Privacy and secure access
  - [x] 11.1 Add security headers and rate limits
    - `X-Robots-Tag: noindex` on authenticated pages
    - In production: CSP, `X-Content-Type-Options: nosniff`, Referrer-Policy, and HSTS on HTML responses
    - A per-user limiter (30 requests per 60 s, counted together) on upload initiation and analysis retry, returning 429 with a retry time
    - _Requirements: 13.7, 13.8, 13.9, 13.5_

  - [x] 11.2 Implement the Deletion service
    - `deleteMemorial`, `deleteAltar`, `deletePhotograph` (keep or delete a confirmed Memory, with the source marked removed on keep), `deleteAccount`
    - Remove DB records, cancel running jobs, and delete S3 objects; on failure keep the data unchanged and record `MediaDeletionRetry`
    - Retry failed media deletes every 60 s up to 5 times in the existing poller, and mark deletion incomplete afterward
    - _Requirements: 4.11, 4.12, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.10_

  - [x]* 11.3 Write unit tests for the Deletion service
    - Altar deletion leaves zero rows and zero objects, an S3 failure retains data and records a retry, a photograph with a confirmed Memory triggers the keep/delete choice, account deletion removes everything
    - _Requirements: 14.2, 14.3, 14.6, 14.8, 14.9, 4.12_

  - [x] 11.4 Build the deletion UI
    - Confirmation dialogs with a focus trap, Escape to cancel, and an accessible name, and nothing deleted on cancel
    - Altar deletion requires typing the exact Altar name
    - Photograph deletion shows the keep/delete choice for confirmed Memories, and delete-account and delete-Memorial controls are included
    - A persistent incomplete-deletion notice, and success and failure messages
    - _Requirements: 14.1, 14.4, 14.5, 14.8, 14.11, 16.7, 16.8, 12.8_

  - [x]* 11.5 Write property test for cross-user access
    - **Property 10: Cross-user access is always denied identically**
    - **Validates: Requirements 13.1, 13.3, 18.9**

  - [x]* 11.6 Write property test for identical not-found responses
    - **Property 11: Non-owned and nonexistent records return identical responses**
    - **Validates: Requirements 3.7, 13.2**

- [x] 12. Demo data and deployment
  - [x] 12.1 Add demonstration seed data
    - Seed script (enabled by an environment flag) creating a demo Memorial with a Photograph in each Candle state: Unlit, Pale (pending suggestions), and Golden (a confirmed Memory)
    - A clear error and unchanged data if seeding fails
    - _Requirements: 17.7, 17.9, 17.8_

  - [x] 12.2 Add Docker deployment and docs
    - Dockerfile and docker-compose (app plus MySQL) with Prisma migrate on start and a health endpoint
    - README with ordered VPS steps from a clean host, and S3 and Bedrock setup, including a private bucket and a least-privilege IAM policy
    - _Requirements: 18.7, 13.11, 13.10_

  - [x]* 12.3 Write smoke tests
    - Security header presence on an authenticated page, the S3 bucket denying anonymous reads, and the health endpoint
    - _Requirements: 13.7, 13.8, 5.6_

- [x] 13. Final checkpoint - Ensure all tests pass
  - Ensure `npm run lint`, `npm run typecheck`, and `npm run test` all pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Property tests use fast-check with at least 100 runs and a comment tag, such as `// Feature: rescue-memories-mvp, Property N: ...`.
- If time runs short, cut from the end of the priority order: seed polish, smoke tests, and the optional unit tests first.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.4"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1", "2.3", "3.1", "5.1", "6.1", "8.1", "10.1"] },
    { "id": 4, "tasks": ["2.2", "2.4", "2.5", "3.3", "5.2", "5.3", "6.2", "6.3", "6.4", "8.2", "8.3", "8.4", "8.5", "8.6", "8.7", "8.8", "8.9", "10.2", "10.3"] },
    { "id": 5, "tasks": ["3.2", "5.4", "5.6", "6.5", "6.6", "6.9", "9.1", "11.1", "11.2"] },
    { "id": 6, "tasks": ["5.5", "6.7", "9.2", "11.3", "11.5", "11.6"] },
    { "id": 7, "tasks": ["6.8"] },
    { "id": 8, "tasks": ["8.10"] },
    { "id": 9, "tasks": ["10.4", "12.1"] },
    { "id": 10, "tasks": ["11.4", "12.2"] },
    { "id": 11, "tasks": ["12.3"] }
  ]
}
```
