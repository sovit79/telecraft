#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { TeleCraft } from "../index.js";
import { runMcpStdioServer } from "../mcp/index.js";
import { buildFullPlaybook, buildPlaybookForProfile } from "../playbook/content.js";
import { formatProfilesTable, resolveProfile } from "../profiles.js";
import { runDemo } from "./demo.js";
import { runInitWizard } from "./init.js";

const CLI_VERSION = "0.2.0";

function parseFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  const eq = args.find((a) => a.startsWith(`${flag}=`));
  if (eq) {
    return eq.slice(flag.length + 1);
  }
  return undefined;
}

function printHelp(): void {
  process.stdout.write(`TeleCraft v${CLI_VERSION} — Telegram Native UX Toolkit, SDK, CLI & MCP Server

Usage:
  telecraft init [--profile minimal|standard|full]  Interactive setup wizard (.env + telecraft.config.json)
  telecraft profiles                                Compare 3 editions (Minimal 7 / Standard 16 / Full 24 tools)
  telecraft mcp [--profile minimal|standard|full]   Start the MCP server over stdio
  telecraft demo [--fast]                           Zero-token terminal showcase of all Telegram UX patterns
  telecraft playbook [--profile <edition>]          Print the Agent UX Playbook (Markdown)
  telecraft doctor [--chat <id>]                    Validate bot token, webhook conflicts, chat & Mini App settings
  telecraft send <text> [--chat <id>] [--thread]    Send a rich Markdown test message
  telecraft --version                               Print TeleCraft version
  telecraft help                                    Show this help
`);
}

async function runDoctor(args: string[]): Promise<void> {
  const chatOverride = parseFlagValue(args, "--chat");
  const tg = new TeleCraft(chatOverride ? { defaultChatId: chatOverride } : {});
  const warnings: string[] = [];

  process.stdout.write(`TeleCraft Doctor (v${CLI_VERSION})\n`);
  process.stdout.write("────────────────────────\n");
  process.stdout.write(`Active profile   : ${tg.config.profile ?? "full"}\n`);
  process.stdout.write(`Token configured : ${tg.config.token ? "YES" : "NO (set TELEGRAM_BOT_TOKEN)"}\n`);
  process.stdout.write(`Default chat_id  : ${tg.getDefaultChatId() ?? "(not set)"}\n`);
  process.stdout.write(`Polling enabled  : ${tg.config.polling}\n`);
  process.stdout.write(`State file       : ${tg.config.stateFile ?? "(in-memory only)"}\n`);
  process.stdout.write(`MiniApp port     : ${tg.config.miniAppPort}\n`);
  process.stdout.write(
    `MiniApp public   : ${tg.config.miniAppPublicUrl ?? "(not set — HTTPS tunnel required for live web_app buttons)"}\n`
  );

  if (tg.config.miniAppPublicUrl && !tg.config.miniAppPublicUrl.startsWith("https://")) {
    warnings.push(
      `TELECRAFT_MINIAPP_PUBLIC_URL (${tg.config.miniAppPublicUrl}) is not HTTPS; Telegram requires HTTPS for native web_app buttons.`
    );
  }

  if (tg.config.stateFile) {
    try {
      const dir = path.dirname(path.resolve(tg.config.stateFile));
      fs.accessSync(dir, fs.constants.W_OK);
    } catch {
      warnings.push(`State file parent directory is not writable: ${tg.config.stateFile}`);
    }
  }

  if (!tg.config.token) {
    process.exitCode = 1;
    return;
  }

  const info = await tg.messages.getChatInfo();
  const bot = info.bot as { id?: number; username?: string; first_name?: string };
  process.stdout.write(`\nBot getMe()      : @${bot.username ?? "unknown"} (id: ${bot.id}, name: ${bot.first_name})\n`);
  if (info.chat) {
    const chat = info.chat as { id?: number; type?: string; title?: string; is_forum?: boolean };
    process.stdout.write(
      `Chat getChat()   : id=${chat.id} type=${chat.type} title="${chat.title ?? ""}" is_forum=${Boolean(chat.is_forum)}\n`
    );
  }

  try {
    const wh = await tg.client.getWebhookInfo();
    const whUrl = wh.url || "(none)";
    process.stdout.write(`Webhook URL      : ${whUrl} (pending updates: ${wh.pending_update_count ?? 0})\n`);
    if (wh.url && tg.config.polling !== false && tg.config.profile !== "minimal") {
      warnings.push(
        `An active Telegram webhook (${wh.url}) is configured while polling is enabled. Telegram will reject getUpdates (409) until the webhook is deleted or you switch to --profile minimal.`
      );
    }
  } catch (err) {
    warnings.push(
      `Could not check webhook status: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (warnings.length > 0) {
    process.stdout.write("\nWarnings:\n");
    for (const w of warnings) {
      process.stdout.write(`  ⚠ ${w}\n`);
    }
  }
  process.stdout.write("\nStatus: OK\n");
}

async function runSend(args: string[]): Promise<void> {
  const chatId = parseFlagValue(args, "--chat");
  const threadRaw = parseFlagValue(args, "--thread");
  const threadId = threadRaw ? Number(threadRaw) : undefined;
  const silent = args.includes("--silent");
  const protect = args.includes("--protect");

  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--chat" || arg === "--thread") {
      i++;
      continue;
    }
    if (
      arg.startsWith("--chat=") ||
      arg.startsWith("--thread=") ||
      arg === "--silent" ||
      arg === "--protect"
    ) {
      continue;
    }
    positional.push(arg);
  }
  const text = positional.join(" ").trim();
  if (!text) {
    process.stderr.write(
      "Usage: telecraft send <markdown text> [--chat <id>] [--thread <id>] [--silent] [--protect]\n"
    );
    process.exitCode = 1;
    return;
  }

  const tg = new TeleCraft();
  if (!tg.config.token) {
    process.stderr.write("Error: TELEGRAM_BOT_TOKEN is not set.\n");
    process.exitCode = 1;
    return;
  }

  const res = await tg.messages.send({
    chatId,
    threadId,
    text,
    disableNotification: silent,
    protectContent: protect
  });
  process.stdout.write(`Sent message(s): ${JSON.stringify(res)}\n`);
}

async function main(): Promise<void> {
  const [cmd = "help", ...rest] = process.argv.slice(2);
  const profileFlag = parseFlagValue(rest, "--profile");

  switch (cmd) {
    case "init":
      await runInitWizard(rest);
      break;
    case "profiles":
      process.stdout.write(formatProfilesTable() + "\n");
      break;
    case "mcp":
      await runMcpStdioServer(profileFlag ? { profile: resolveProfile(profileFlag) } : {});
      break;
    case "demo":
      await runDemo({ fast: rest.includes("--fast") });
      break;
    case "playbook":
      process.stdout.write(
        (profileFlag ? buildPlaybookForProfile(resolveProfile(profileFlag)) : buildFullPlaybook()) + "\n"
      );
      break;
    case "doctor":
      await runDoctor(rest);
      break;
    case "send":
      await runSend(rest);
      break;
    case "--version":
    case "-v":
    case "version":
      process.stdout.write(`telecraft v${CLI_VERSION}\n`);
      break;
    case "help":
    case "--help":
    case "-h":
      printHelp();
      break;
    default:
      process.stderr.write(`Unknown command: ${cmd}\n\n`);
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
