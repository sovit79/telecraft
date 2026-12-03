#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { TeleCraft } from "../index.js";
import { getEnabledToolSet, resolveProfile } from "../profiles.js";
import type { TeleCraftProfile } from "../types.js";
import { createTeleCraftMcpServer } from "./server.js";

function parseCliProfile(argv: string[]): TeleCraftProfile | undefined {
  const idx = argv.indexOf("--profile");
  if (idx !== -1 && idx + 1 < argv.length) {
    return resolveProfile(argv[idx + 1]);
  }
  const eq = argv.find((a) => a.startsWith("--profile="));
  if (eq) {
    return resolveProfile(eq.slice("--profile=".length));
  }
  return undefined;
}

export async function runMcpStdioServer(options: { profile?: TeleCraftProfile } = {}): Promise<void> {
  const cliProfile = options.profile ?? parseCliProfile(process.argv.slice(2));
  const telecraft = new TeleCraft(cliProfile ? { profile: cliProfile } : {});
  const activeProfile: TeleCraftProfile = telecraft.config.profile ?? "full";
  const enabledTools = getEnabledToolSet(activeProfile, telecraft.config.enabledTools);

  const server = createTeleCraftMcpServer(telecraft, { profile: activeProfile });

  const explicitPolling = process.env.TELECRAFT_POLLING === "true";
  const shouldPoll =
    Boolean(telecraft.config.token) &&
    telecraft.config.polling !== false &&
    (activeProfile !== "minimal" || explicitPolling);

  if (shouldPoll) {
    try {
      await telecraft.start({ polling: true, miniApp: false });
      telecraft.logger.info("TeleCraft bidirectional Telegram polling started");
    } catch (err) {
      telecraft.logger.warn("Telegram polling failed to start; send-only tools remain active", {
        err: err instanceof Error ? err.message : String(err)
      });
    }
  } else if (activeProfile === "minimal" && telecraft.config.token) {
    telecraft.logger.info("Minimal profile active: send-only mode (polling skipped)");
  } else if (!telecraft.config.token) {
    telecraft.logger.warn(
      "TELEGRAM_BOT_TOKEN is not set; playbook prompts/resources work, Telegram API calls require a token"
    );
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  telecraft.logger.info("TeleCraft MCP Server ready on stdio", {
    profile: activeProfile,
    tools: enabledTools.size
  });

  const shutdown = async () => {
    await telecraft.stop();
    await server.close();
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

// Run when executed directly as telecraft-mcp binary
const isEntry =
  process.argv[1] &&
  (process.argv[1].endsWith("mcp/index.js") ||
    process.argv[1].endsWith("mcp\\index.js") ||
    process.argv[1].endsWith("mcp/index.ts") ||
    process.argv[1].endsWith("mcp\\index.ts") ||
    process.argv[1].includes("telecraft-mcp"));

if (isEntry) {
  runMcpStdioServer().catch((err) => {
    process.stderr.write(`Fatal TeleCraft MCP error: ${err instanceof Error ? err.stack : String(err)}\n`);
    process.exit(1);
  });
}
