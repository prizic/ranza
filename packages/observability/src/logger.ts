import { redact, type RedactionOptions } from "./redact";

export type LogLevel = "debug" | "info" | "warn" | "error";

const SEVERITY: Record<LogLevel | "silent", number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const LEVELS = Object.keys(SEVERITY) as (LogLevel | "silent")[];

/**
 * The level a host's configuration names, or undefined when it names none.
 *
 * A value that is not a level is ignored rather than refused: a process that
 * will not start over a typo in how chatty it is, is worse than a chatty one.
 */
export function parseLogLevel(
  configured: string | undefined,
): LogLevel | "silent" | undefined {
  return LEVELS.find((level) => level === configured?.trim().toLowerCase());
}

/** Receives one finished line, already serialized, without its newline. */
export type LogSink = (line: string, level: LogLevel) => void;

export interface LogFields {
  requestId?: string;
  operation?: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
  error?: unknown;
}

export interface LogRecord extends LogFields {
  timestamp: string;
  level: LogLevel;
  service: string;
  event: string;
}

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
  /** A logger that stamps every line with these fields, as a request does. */
  child(bindings: Pick<LogFields, "requestId" | "operation" | "meta">): Logger;
}

export interface LoggerOptions extends RedactionOptions {
  service: string;
  /** Lines below this level are dropped. `info` unless stated. */
  level?: LogLevel | "silent";
  /**
   * Where lines go. Standard output and error through `console` unless stated,
   * which works in every runtime this package is imported into.
   */
  sink?: LogSink;
  /** The clock, so a test can state what time it is. */
  now?: () => Date;
}

function consoleSink(line: string, level: LogLevel): void {
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

/**
 * Newline-delimited JSON, one object per event.
 *
 * Reads no environment: the host decides the level and the sink and passes
 * them in. A logger that discovered its own configuration would behave
 * differently in a test than in the process it is meant to describe.
 *
 * Logging never throws. A sink that fails is reported once per line on the
 * console, because the line that failed to be written is the one somebody is
 * going to want.
 */
export function createLogger(options: LoggerOptions): Logger {
  const threshold = SEVERITY[options.level ?? "info"];
  const sink = options.sink ?? consoleSink;
  const now = options.now ?? (() => new Date());
  const redaction: RedactionOptions =
    options.maskEmails === undefined ? {} : { maskEmails: options.maskEmails };

  function build(
    bindings: Pick<LogFields, "requestId" | "operation" | "meta">,
  ): Logger {
    function write(level: LogLevel, event: string, fields: LogFields = {}) {
      if (SEVERITY[level] < threshold) return;

      const merged: LogFields = { ...bindings, ...fields };
      if (bindings.meta || fields.meta) {
        merged.meta = { ...bindings.meta, ...fields.meta };
      }

      const record: LogRecord = {
        timestamp: now().toISOString(),
        level,
        service: options.service,
        event,
        ...merged,
      };

      let line: string;
      try {
        line = JSON.stringify(redact(record, redaction));
      } catch (serializationError) {
        line = JSON.stringify({
          timestamp: record.timestamp,
          level: "error",
          service: options.service,
          event: "log.serialization_failed",
          meta: { originalEvent: event },
          error: String(serializationError),
        });
      }

      try {
        sink(line, level);
      } catch (sinkError) {
        console.error("log.sink_failed", String(sinkError), line);
      }
    }

    return {
      debug: (event, fields) => write("debug", event, fields),
      info: (event, fields) => write("info", event, fields),
      warn: (event, fields) => write("warn", event, fields),
      error: (event, fields) => write("error", event, fields),
      child: (extra) =>
        build({
          ...bindings,
          ...extra,
          ...(bindings.meta || extra.meta
            ? { meta: { ...bindings.meta, ...extra.meta } }
            : {}),
        }),
    };
  }

  return build({});
}
