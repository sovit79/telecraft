import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  TeleCraft,
  buildPlaybookForProfile,
  formatProfilesTable,
  resolveProfile
} from "../src/index.js";
import { createTeleCraftMcpServer } from "../src/mcp/server.js";

describe("3-Tier Edition Profiles", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const fn of cleanups) await fn();
    cleanups.length = 0;
  });

  async function inspectProfile(profile: "minimal" | "standard" | "full", enabledTools?: string[]) {
    const tg = new TeleCraft({
      token: "12345:TEST_TOKEN",
      polling: false,
      logLevel: "silent",
      profile,
      enabledTools
    });
    const server = createTeleCraftMcpServer(tg);
    const client = new Client({ name: "profile-test", version: "0.1.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await server.connect(st);
    await client.connect(ct);
    cleanups.push(async () => {
      await client.close();
      await server.close();
      await tg.stop();
    });

    const tools = (await client.listTools()).tools.map((t) => t.name);
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
    return { tools, prompts };
  }

  it("resolves numeric and alias edition names", () => {
    expect(resolveProfile("1")).toBe("minimal");
    expect(resolveProfile("lite")).toBe("minimal");
    expect(resolveProfile("2")).toBe("standard");
    expect(resolveProfile("medium")).toBe("standard");
    expect(resolveProfile("3")).toBe("full");
    expect(resolveProfile("max")).toBe("full");
    expect(resolveProfile(undefined)).toBe("full");
  });

  it("exposes exact tool & prompt counts for Minimal (7/2), Standard (16/4), and Full (24/6)", async () => {
    const min = await inspectProfile("minimal");
    expect(min.tools).toHaveLength(7);
    expect(min.prompts).toHaveLength(2);
    expect(min.tools).toContain("tg_thinking_start");
    expect(min.tools).not.toContain("tg_ask_approval");
    expect(min.tools).not.toContain("tg_miniapp_launch");

    const std = await inspectProfile("standard");
    expect(std.tools).toHaveLength(16);
    expect(std.prompts).toHaveLength(4);
    expect(std.tools).toContain("tg_ask_approval");
    expect(std.tools).toContain("tg_progress_card");
    expect(std.tools).not.toContain("tg_miniapp_launch");

    const full = await inspectProfile("full");
    expect(full.tools).toHaveLength(24);
    expect(full.prompts).toHaveLength(6);
    expect(full.tools).toContain("tg_miniapp_launch");
    expect(full.tools).toContain("tg_send_poll");
  });

  it("supports custom enabledTools whitelist overrides", async () => {
    const custom = await inspectProfile("full", ["tg_send_message", "tg_react"]);
    expect(custom.tools).toEqual(["tg_send_message", "tg_react"]);
  });

  it("tailors playbook content to the active profile", () => {
    const minGuide = buildPlaybookForProfile("minimal");
    expect(minGuide).toContain("tg_thinking_start");
    expect(minGuide).not.toContain("tg_miniapp_launch");
    expect(minGuide).not.toContain("tg_send_poll");

    expect(formatProfilesTable()).toContain("1. Minimal");
    expect(formatProfilesTable()).toContain("2. Standard");
    expect(formatProfilesTable()).toContain("3. Full");
  });
});
