import fs from "node:fs";
import path from "node:path";
import type { LogLevel } from "./logger.js";
import { resolveProfile } from "./profiles.js";
import type { ChatId, TeleCraftConfig, TeleCraftProfile } from "./types.js";

/**
 * Parse a .env file into key/value pairs without mutating process.env unless requested.
 */
export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

/**
 * Load .env from cwd (or given directory) into a dictionary, merged with process.env.
 */
export function loadEnv(cwd: string = process.cwd()): Record<string, string | undefined> {
  const envPath = path.join(cwd, ".env");
  let fileEnv: Record<string, string> = {};
  try {
    if (fs.existsSync(envPath)) {
      fileEnv = parseDotEnv(fs.readFileSync(envPath, "utf8"));
    }
  } catch {
    // ignore unreadable .env
  }
  return {
    ...fileEnv,
    ...process.env
  };
}

export interface FileConfig {
  profile?: TeleCraftProfile;
  defaultChatId?: ChatId;
  polling?: boolean;
  streamIntervalMs?: number;
  miniAppPort?: number;
  miniAppPublicUrl?: string;
  enabledTools?: string[];
}

export function loadFileConfig(cwd: string = process.cwd()): FileConfig {
  const cfgPath = path.join(cwd, "telecraft.config.json");
  try {
    if (!fs.existsSync(cfgPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as Record<string, unknown>;
    return {
      profile: parsed.profile ? resolveProfile(String(parsed.profile)) : undefined,
      defaultChatId:
        typeof parsed.defaultChatId === "string" || typeof parsed.defaultChatId === "number"
          ? parsed.defaultChatId
          : undefined,
      polling: typeof parsed.polling === "boolean" ? parsed.polling : undefined,
      streamIntervalMs:
        typeof parsed.streamIntervalMs === "number" ? parsed.streamIntervalMs : undefined,
      miniAppPort: typeof parsed.miniAppPort === "number" ? parsed.miniAppPort : undefined,
      miniAppPublicUrl:
        typeof parsed.miniAppPublicUrl === "string" && parsed.miniAppPublicUrl
          ? parsed.miniAppPublicUrl
          : undefined,
      enabledTools: Array.isArray(parsed.enabledTools)
        ? parsed.enabledTools.map(String).filter(Boolean)
        : undefined
    };
  } catch {
    return {};
  }
}

function parseLogLevel(raw: string | undefined): LogLevel {
  switch ((raw || "").toLowerCase()) {
    case "debug":
      return "debug";
    case "warn":
      return "warn";
    case "error":
      return "error";
    case "silent":
      return "silent";
    default:
      return "info";
  }
}

export function resolveConfig(
  overrides: Partial<TeleCraftConfig> = {},
  cwd: string = process.cwd()
): TeleCraftConfig {
  const fileCfg = loadFileConfig(cwd);
  const env = loadEnv(cwd);
  const token = overrides.token ?? env.TELEGRAM_BOT_TOKEN ?? "";
  const defaultChatId =
    overrides.defaultChatId ??
    (env.TELEGRAM_DEFAULT_CHAT_ID ? env.TELEGRAM_DEFAULT_CHAT_ID : undefined) ??
    fileCfg.defaultChatId;
  const profile =
    overrides.profile ??
    (env.TELECRAFT_PROFILE ? resolveProfile(env.TELECRAFT_PROFILE) : undefined) ??
    fileCfg.profile ??
    "full";
  const enabledTools =
    overrides.enabledTools ??
    (env.TELECRAFT_TOOLS
      ? env.TELECRAFT_TOOLS.split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined) ??
    fileCfg.enabledTools;
  const polling =
    overrides.polling !== undefined
      ? overrides.polling
      : env.TELECRAFT_POLLING !== undefined
        ? env.TELECRAFT_POLLING !== "false"
        : fileCfg.polling ?? true;
  const streamIntervalMs =
    overrides.streamIntervalMs ??
    (env.TELECRAFT_STREAM_INTERVAL_MS
      ? Number(env.TELECRAFT_STREAM_INTERVAL_MS)
      : fileCfg.streamIntervalMs ?? 650);
  const miniAppPort =
    overrides.miniAppPort ??
    (env.TELECRAFT_MINIAPP_PORT ? Number(env.TELECRAFT_MINIAPP_PORT) : fileCfg.miniAppPort ?? 4820);
  const miniAppPublicUrl =
    overrides.miniAppPublicUrl ??
    (env.TELECRAFT_MINIAPP_PUBLIC_URL || fileCfg.miniAppPublicUrl || undefined);
  const logLevel = overrides.logLevel ?? parseLogLevel(env.TELECRAFT_LOG_LEVEL);

  return {
    token,
    defaultChatId,
    profile,
    enabledTools,
    polling,
    apiRoot: overrides.apiRoot ?? env.TELEGRAM_API_ROOT,
    streamIntervalMs:
      Number.isFinite(streamIntervalMs) && streamIntervalMs >= 100 ? streamIntervalMs : 650,
    miniAppPort: Number.isFinite(miniAppPort) && miniAppPort >= 0 ? miniAppPort : 4820,
    miniAppPublicUrl,
    logLevel,
    fetchFn: overrides.fetchFn
  };
}

export function requireChatId(chatId: ChatId | undefined, defaultChatId?: ChatId): ChatId {
  const resolved = chatId ?? defaultChatId;
  if (resolved === undefined || resolved === "") {
    throw new Error(
      "chat_id is required (pass chatId explicitly or set TELEGRAM_DEFAULT_CHAT_ID)"
    );
  }
  return resolved;
}
