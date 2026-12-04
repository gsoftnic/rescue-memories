
# Rescue Memories — Technical Steering

## Engineering Philosophy

Build a reliable, secure, maintainable, and demonstrable
application using the simplest architecture that satisfies
the product requirements.

Prioritize working functionality over unnecessary abstraction.

Do not overengineer.

Do not introduce technologies without a clear justification.

## Technology Stack

- Next.js using the App Router
- React
- TypeScript with strict mode
- Tailwind CSS
- Prisma ORM
- MySQL
- Amazon S3 for private media storage
- Amazon Bedrock for AI-powered memory analysis
- Amazon Transcribe for audio transcription
- Vitest for unit and integration testing
- fast-check for property-based testing
- Docker for reproducible development and deployment

Use stable, mutually compatible versions of dependencies.

Do not install experimental dependencies unless explicitly
approved.

## Application Architecture

Use a modular monolithic architecture.

The primary application should contain:

- User interface
- Server-side application logic
- API endpoints
- Authentication
- Authorization
- Database access
- Memory management
- AI orchestration

Background processing must be separated from interactive
request handling whenever processing may take significant
time or consume substantial resources.

Do not introduce microservices.

Do not introduce Kubernetes.

Do not create separate services unless there is a
specific technical requirement and approval.

## Application Structure

Organize the application by domain and responsibility.

Prefer clear modules such as:

- Authentication
- Altars
- Memorials
- Memories
- Media
- AI Processing
- Questions
- Family Contributions
- Privacy
- Storage

Keep business logic separate from UI components.

Avoid unnecessarily large components, duplicated logic,
and tightly coupled modules.

## Database

Use MySQL with Prisma.

Requirements:

- Explicit relations
- Foreign key constraints
- Appropriate indexes
- Validated data
- Consistent timestamps
- Database migrations
- Referential integrity
- Secure ownership relationships

Do not modify the production database manually.

All schema changes must use Prisma migrations.

Do not store large media files in the database.

## Authentication and Authorization

Authentication and authorization must be implemented
server-side.

Never trust client-provided user IDs or ownership claims.

Every private altar, memorial, memory, and media
operation must verify ownership or explicit authorization.

Prevent insecure direct object reference vulnerabilities.

Use secure session management.

Never expose session secrets or authentication tokens
in client-side code.

## Media Storage

Store original photographs and audio files in Amazon S3.

S3 buckets must remain private.

Use signed URLs for authorized uploads and downloads.

Signed URLs must have limited expiration times.

Validate:

- File type
- File size
- File extension
- MIME type
- Upload ownership
- Upload status

Do not trust file extensions alone.

Preserve original uploaded media.

AI-generated content must never silently replace
the original media.

## AI Architecture

AI integrations must be isolated behind dedicated
server-side services.

AI processing must:

- Use explicit input validation
- Handle errors and timeouts
- Avoid unnecessary repeated requests
- Track processing status
- Preserve AI output provenance
- Allow human review and correction
- Avoid fabricating personal facts
- Return structured results whenever practical

Never expose AI provider credentials to the client.

Never treat AI-generated output as family-confirmed.

AI results must not overwrite family-confirmed
or family-edited content.

## Background Processing

Long-running AI operations must not block
interactive application requests.

Use a reliable background processing mechanism
appropriate for the MVP.

Processing jobs must support:

- Pending status
- Processing status
- Completed status
- Failed status
- Retry handling
- Error recording
- Creation timestamps
- Completion timestamps

Processing must be idempotent whenever possible.

Do not introduce a separate queue infrastructure
without evaluating the simplest reliable option.

## API and Validation

Validate all input on the server.

Use typed schemas for API input and output.

Return consistent error responses.

Never expose internal stack traces to end users.

Validate authorization independently of input validation.

## Security

Security is a core product requirement.

- Never commit secrets.
- Never expose AWS credentials.
- Never expose private S3 objects.
- Never trust client-side validation.
- Prevent unauthorized access to private memories.
- Protect against malicious uploads.
- Validate all server-side inputs.
- Apply appropriate rate limits to sensitive endpoints.
- Use secure headers.
- Avoid logging private media or sensitive personal content.
- Use least-privilege permissions.
- Keep dependencies reasonably up to date.

## Privacy and Data Deletion

Users must be able to delete their altar and associated
personal data.

Deletion must include related database records
and stored media, subject to the application's
defined deletion workflow.

Avoid orphaned media files.

Do not retain personal media unnecessarily.

## Testing

Use Vitest.

Use fast-check for property-based testing
where it provides meaningful coverage.

Prioritize tests for:

- Authorization
- Altar ownership
- Memory ownership
- AI provenance
- Family edits
- Candle state transitions
- Upload validation
- Processing jobs
- Deletion integrity

Do not claim a test passed unless it was executed
and its result was verified.

## Code Quality

- TypeScript strict mode
- Avoid any unless justified
- No unused code
- No unnecessary dependencies
- No duplicated business logic
- Small and maintainable modules
- Clear naming
- Meaningful error handling
- Accessible UI
- Responsive design

Run linting, type checking, and relevant tests
before considering implementation tasks complete.

## Environment and Configuration

Use environment variables for configuration.

Maintain:

- .env.example
- Local development configuration
- Production configuration guidance

Never commit .env files, private keys,
credentials, or secrets.

## Deployment

The MVP must be deployable using Docker
on a conventional Linux VPS.

Deployment should be straightforward,
repeatable, and documented.

Avoid infrastructure that increases operational
complexity without improving the demo.

## AI Agent Rules

Before implementing any feature:

1. Read the relevant steering files.
2. Read the active specification.
3. Understand the existing project architecture.
4. Identify dependencies and affected modules.
5. Implement only the requested task.
6. Add or update tests.
7. Run the required checks.
8. Report what changed and what was verified.

Never silently expand the scope.

Never make major architectural changes
without presenting the rationale for approval.
