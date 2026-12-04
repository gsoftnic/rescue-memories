/**
 * Typed server errors and the single mapping to HTTP responses.
 * Route handlers never build error JSON by hand (Req 13.4).
 */

export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Unowned and nonexistent records are indistinguishable (Req 3.7, 13.1-13.3). */
export class NotFoundError extends AppError {
  constructor() {
    super("Not found");
  }
}

export class ValidationError extends AppError {
  readonly field: string;
  readonly userMessage: string;
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
    this.userMessage = message;
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super("Unauthenticated");
  }
}

export class RateLimitedError extends AppError {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super("Rate limited");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class UploadRejectedError extends AppError {
  readonly reason: string;
  constructor(reason: string) {
    super("Upload rejected");
    this.reason = reason;
  }
}

/** Surfaced through ProcessingJob status, not HTTP. Message is capped and never carries stack traces. */
export class AnalysisFailedError extends AppError {
  constructor(message: string) {
    super(message.slice(0, 500));
  }
}

export class ConflictError extends AppError {
  readonly userMessage: string;
  constructor(message: string) {
    super(message);
    this.userMessage = message;
  }
}

export const NOT_FOUND_BODY = Object.freeze({
  errorType: "not_found",
  message: "Not found",
});

export const INTERNAL_ERROR_BODY = Object.freeze({
  errorType: "internal",
  message: "Something went wrong",
});

export interface ErrorLogger {
  error(message: string, meta?: Record<string, unknown>): void;
}

function json(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * Maps any thrown value to an HTTP response. Unknown errors become a generic 500;
 * only the error name is logged, never its message (it could contain user content, Req 13.6).
 */
export function toHttpResponse(error: unknown, logger?: ErrorLogger): Response {
  if (error instanceof NotFoundError) return json(404, NOT_FOUND_BODY);
  if (error instanceof ValidationError) {
    return json(400, { errorType: "validation", field: error.field, message: error.userMessage });
  }
  if (error instanceof UnauthenticatedError) return new Response(null, { status: 401 });
  if (error instanceof RateLimitedError) {
    return json(
      429,
      { errorType: "rate_limited", retryAfterSeconds: error.retryAfterSeconds },
      { "retry-after": String(error.retryAfterSeconds) },
    );
  }
  if (error instanceof UploadRejectedError) {
    return json(200, { status: "Rejected", reason: error.reason });
  }
  if (error instanceof ConflictError) {
    return json(409, { errorType: "conflict", message: error.userMessage });
  }
  logger?.error("unhandled_error", {
    errorName: error instanceof Error ? error.name : typeof error,
  });
  return json(500, INTERNAL_ERROR_BODY);
}
