/**
 * Logger wrapper that never emits photo, memory, or answer content (Req 13.6).
 * Only primitive metadata under non-sensitive keys is kept; strings are length-capped.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogSink = (line: string) => void;

const SENSITIVE_KEY =
  /text|content|description|answer|memory|memories|photo|image|bytes|buffer|body|base64|suggestion|question|password|token|secret|email|cookie|authorization/i;

const MAX_STRING = 200;

export function sanitizeMeta(meta: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!meta) return out;
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEY.test(key)) {
      out[key] = "[redacted]";
    } else if (typeof value === "string") {
      out[key] = value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
    } else if (typeof value === "number" || typeof value === "boolean" || value === null) {
      out[key] = value;
    } else if (value !== undefined) {
      out[key] = "[omitted]"; // objects, arrays, errors, buffers: never serialized
    }
  }
  return out;
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

const defaultSink: LogSink = (line) => console.log(line);

export function createLogger(sink: LogSink = defaultSink): Logger {
  const emit = (level: LogLevel, message: string, meta?: Record<string, unknown>) => {
    sink(JSON.stringify({ level, message: message.slice(0, MAX_STRING), ...sanitizeMeta(meta) }));
  };
  return {
    debug: (m, meta) => emit("debug", m, meta),
    info: (m, meta) => emit("info", m, meta),
    warn: (m, meta) => emit("warn", m, meta),
    error: (m, meta) => emit("error", m, meta),
  };
}

export const logger: Logger = createLogger();
