export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99
};

export interface Logger {
  level: LogLevel;
  debug(msg: string, meta?: unknown): void;
  info(msg: string, meta?: unknown): void;
  warn(msg: string, meta?: unknown): void;
  error(msg: string, meta?: unknown): void;
}

function formatMeta(meta: unknown): string {
  if (meta === undefined) return "";
  if (meta instanceof Error) {
    return ` ${meta.stack || meta.message}`;
  }
  try {
    return ` ${JSON.stringify(meta)}`;
  } catch {
    return ` ${String(meta)}`;
  }
}

/**
 * Create a structured stderr logger.
 * Strictly writes to process.stderr so MCP stdio JSON-RPC on stdout is never corrupted.
 */
export function createLogger(level: LogLevel = "info", scope = "telecraft"): Logger {
  const write = (msgLevel: Exclude<LogLevel, "silent">, msg: string, meta?: unknown): void => {
    if (LEVEL_RANK[msgLevel] < LEVEL_RANK[level]) return;
    const ts = new Date().toISOString();
    process.stderr.write(`[${ts}] [${scope}] [${msgLevel.toUpperCase()}] ${msg}${formatMeta(meta)}\n`);
  };

  return {
    level,
    debug: (msg, meta) => write("debug", msg, meta),
    info: (msg, meta) => write("info", msg, meta),
    warn: (msg, meta) => write("warn", msg, meta),
    error: (msg, meta) => write("error", msg, meta)
  };
}
