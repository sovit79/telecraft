import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { TeleCraft } from "../index.js";
import {
  FORMATTING_GUIDE_MD,
  PROFILES_OVERVIEW_MD,
  UX_DECISION_MATRIX_MD,
  UX_EXAMPLES_MD,
  buildPlaybookForProfile
} from "../playbook/content.js";
import {
  PROFILE_SPECS,
  getEnabledPromptSet,
  getEnabledToolSet
} from "../profiles.js";
import type { InlineButtonSpec, MiniAppSpec, TeleCraftProfile } from "../types.js";

const chatIdSchema = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Target Telegram chat_id or @username. Optional if TELEGRAM_DEFAULT_CHAT_ID is set.");

const inlineButtonSchema: z.ZodType<InlineButtonSpec> = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("callback").default("callback"),
    text: z.string().describe("Button label shown to user"),
    callbackData: z.string().describe("Payload sent back when clicked (auto-shortened if > 64 bytes)")
  }),
  z.object({
    type: z.literal("url"),
    text: z.string().describe("Button label"),
    url: z.string().describe("HTTPS or tg:// URL to open")
  }),
  z.object({
    type: z.literal("web_app"),
    text: z.string().describe("Button label"),
    url: z.string().describe("HTTPS Mini App URL")
  }),
  z.object({
    type: z.literal("copy_text"),
    text: z.string().describe("Button label"),
    copyText: z.string().describe("Text copied to user clipboard on tap")
  })
]);

const buttonRowsSchema = z
  .array(z.array(inlineButtonSchema))
  .optional()
  .describe("2D array of inline keyboard button rows");

const fieldSchema = z.object({
  label: z.string(),
  value: z.string(),
  inline: z.boolean().optional().describe("Render adjacent inline fields compactly on the same line")
});

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

function deriveErrorHint(message: string, code?: number): string | undefined {
  if (/chat_id is required/i.test(message)) {
    return "Pass chat_id explicitly or set TELEGRAM_DEFAULT_CHAT_ID in your environment.";
  }
  if (/401|unauthorized|dummy_token/i.test(message) || code === 401) {
    return "Check TELEGRAM_BOT_TOKEN (get a valid token from @BotFather) and run `telecraft doctor`.";
  }
  if (code === 409 || /terminated by other getUpdates|can't use getUpdates method while webhook is active/i.test(message)) {
    return "Another bot instance is polling or a webhook is active. Delete the webhook or switch to `--profile minimal` (send-only).";
  }
  if (code === 403 || /bot was blocked|not enough rights|forbidden/i.test(message)) {
    return "The bot lacks permission or was blocked by the user/chat. Verify bot membership and admin rights.";
  }
  if (/chat not found/i.test(message)) {
    return "The user must start a DM with the bot first, or the bot must be added to the target group/channel.";
  }
  if (/message thread not found|topic/i.test(message)) {
    return "Verify the chat is a Forum-enabled supergroup (via tg_get_chat_info) and thread_id is valid.";
  }
  if (/Media file not found/i.test(message)) {
    return "Verify the local file path exists, or pass an HTTPS URL, data:/base64: URI, or Telegram file_id.";
  }
  if (code === 429 || /too many requests/i.test(message)) {
    return "Telegram rate limit hit; reduce update frequency or increase TELECRAFT_STREAM_INTERVAL_MS.";
  }
  return undefined;
}

function errorResult(err: unknown) {
  const anyErr = err as Record<string, unknown> | null;
  const message = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const code =
    typeof anyErr?.error_code === "number"
      ? anyErr.error_code
      : typeof anyErr?.statusCode === "number"
        ? anyErr.statusCode
        : undefined;
  const hint = deriveErrorHint(message, code);
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            error: message,
            ...(code !== undefined ? { error_code: code } : {}),
            ...(hint ? { hint } : {})
          },
          null,
          2
        )
      }
    ]
  };
}

export interface TeleCraftMcpOptions {
  profile?: TeleCraftProfile;
  enabledTools?: string[];
}

/**
 * Create and configure the TeleCraft MCP Server, filtered by edition profile (minimal | standard | full)
 * or an explicit enabledTools list.
 */
export function createTeleCraftMcpServer(
  telecraft: TeleCraft,
  options: TeleCraftMcpOptions = {}
): McpServer {
  const activeProfile: TeleCraftProfile = options.profile ?? telecraft.config.profile ?? "full";
  const enabledTools = getEnabledToolSet(
    activeProfile,
    options.enabledTools ?? telecraft.config.enabledTools
  );
  const enabledPrompts = getEnabledPromptSet(activeProfile);

  const server = new McpServer({
    name: "telecraft",
    version: "0.2.0"
  });

  const registerTool: typeof server.registerTool = ((
    name: string,
    config: Parameters<typeof server.registerTool>[1],
    cb: Parameters<typeof server.registerTool>[2]
  ) => {
    if (!enabledTools.has(name)) {
      return undefined as never;
    }
    const wrappedCb = (async (...args: unknown[]) => {
      try {
        return await (cb as (...a: unknown[]) => Promise<unknown>)(...args);
      } catch (err) {
        telecraft.logger.warn(`MCP tool ${name} failed`, {
          err: err instanceof Error ? err.message : String(err)
        });
        return errorResult(err);
      }
    }) as Parameters<typeof server.registerTool>[2];
    return server.registerTool(name, config, wrappedCb);
  }) as typeof server.registerTool;

  const registerPrompt: typeof server.registerPrompt = ((
    name: string,
    config: Parameters<typeof server.registerPrompt>[1],
    cb: Parameters<typeof server.registerPrompt>[2]
  ) => {
    if (!enabledPrompts.has(name)) {
      return undefined as never;
    }
    return server.registerPrompt(name, config, cb);
  }) as typeof server.registerPrompt;

  // ---------------------------------------------------------------------------
  // 1-4: Thinking & Progress Streaming Tools
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_thinking_start",
    {
      title: "Start Thinking & Live Stream",
      description:
        "Use when starting non-trivial reasoning or >3s work. Shows typing action, optional 👀 reaction on the user message, and opens a live streaming draft (Bot API 9.3+ sendMessageDraft with automatic edit fallback).",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional().describe("Forum topic message_thread_id"),
        reply_to_message_id: z.number().int().optional().describe("User message ID to reply/react to"),
        status: z
          .enum(["thinking", "searching", "coding", "tool", "writing", "custom"])
          .optional()
          .describe("Status indicator preset"),
        status_label: z.string().optional().describe("Custom status header (e.g. '🔍 Reading auth.ts...')"),
        initial_thought: z.string().optional().describe("First visible reasoning step"),
        mode: z.enum(["auto", "draft", "edit"]).optional().describe("Streaming mode (default auto)"),
        react: z
          .union([z.string(), z.literal(false)])
          .optional()
          .describe("Reaction emoji on reply_to_message_id (default 👀; pass false to disable)"),
        can_stop: z.boolean().optional().describe("Show Stop button on native draft if supported")
      }
    },
    async (args) => {
      const handle = await telecraft.thinking.start({
        chatId: args.chat_id,
        threadId: args.thread_id,
        replyToMessageId: args.reply_to_message_id,
        status: args.status,
        statusLabel: args.status_label,
        initialThought: args.initial_thought,
        mode: args.mode,
        react: args.react,
        canStop: args.can_stop
      });
      const session = telecraft.thinking.getSession(handle.sessionId);
      return jsonResult({
        session_id: handle.sessionId,
        mode: session?.mode ?? "draft",
        chat_id: session?.chatId
      });
    }
  );

  registerTool(
    "tg_thinking_update",
    {
      title: "Update Thinking Stream",
      description:
        "Update an active thinking session with a new reasoning step, status change, progress %, or streamed partial text. Rapid updates are throttled automatically with a trailing flush.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        session_id: z.string().describe("session_id returned by tg_thinking_start"),
        status: z.enum(["thinking", "searching", "coding", "tool", "writing", "custom"]).optional(),
        status_label: z.string().optional(),
        thought_step: z.string().optional().describe("Append a concise reasoning bullet"),
        text: z.string().optional().describe("Replace streamed preview text"),
        append_text: z.string().optional().describe("Append chunk to streamed preview text"),
        progress: z.number().min(0).max(100).optional().describe("Optional 0-100 progress bar"),
        force: z.boolean().optional().describe("Bypass stream throttle and push immediately")
      }
    },
    async (args) => {
      const state = await telecraft.thinking.update(args.session_id, {
        status: args.status,
        statusLabel: args.status_label,
        thoughtStep: args.thought_step,
        text: args.text,
        appendText: args.append_text,
        progress: args.progress,
        force: args.force
      });
      return jsonResult({
        session_id: state.sessionId,
        mode: state.mode,
        thought_steps: state.thoughtSteps.length,
        text_length: state.text.length
      });
    }
  );

  registerTool(
    "tg_thinking_finish",
    {
      title: "Finish or Abort Thinking Stream",
      description:
        "Finalize a thinking session into a permanent rich Telegram message (converting Markdown to HTML, collapsing thought steps into <blockquote expandable>, attaching optional inline buttons, and updating reaction to ✅). Pass abort: true to cancel a session cleanly with ❌ reaction.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        session_id: z.string().describe("session_id returned by tg_thinking_start"),
        final_text: z.string().optional().describe("Final response (Markdown by default; required unless abort is true)"),
        abort: z.boolean().optional().describe("Set true to cancel/abort the active thinking session cleanly"),
        abort_reason: z.string().optional().describe("Optional reason displayed when abort is true"),
        show_thinking: z
          .enum(["expandable", "hidden", "inline"])
          .optional()
          .describe("How to render collected thought steps (default expandable)"),
        thinking_title: z.string().optional().describe("Header for collapsible thought quote"),
        buttons: buttonRowsSchema,
        react_emoji: z
          .union([z.string(), z.literal(false)])
          .optional()
          .describe("Final reaction on user message (default ✅; false to skip)"),
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        disable_web_page_preview: z.boolean().optional(),
        protect_content: z.boolean().optional().describe("Prevent forwarding/saving of the message"),
        disable_notification: z.boolean().optional().describe("Send silently without notification sound")
      }
    },
    async (args) => {
      if (args.abort) {
        await telecraft.thinking.abort(args.session_id, args.abort_reason ?? "Cancelled.");
        return jsonResult({
          session_id: args.session_id,
          aborted: true,
          reason: args.abort_reason ?? "Cancelled."
        });
      }
      if (!args.final_text) {
        throw new Error("final_text is required unless abort is true");
      }
      const res = await telecraft.thinking.finish(args.session_id, {
        finalText: args.final_text,
        showThinking: args.show_thinking,
        thinkingTitle: args.thinking_title,
        buttons: args.buttons,
        reactEmoji: args.react_emoji,
        parseMode: args.parse_mode,
        disableWebPagePreview: args.disable_web_page_preview,
        protectContent: args.protect_content,
        disableNotification: args.disable_notification
      });
      return jsonResult(res);
    }
  );

  registerTool(
    "tg_progress_card",
    {
      title: "Live Progress Bar Card",
      description:
        "Use for multi-step pipelines (builds, deployments, research, batch jobs). Creates a single card with a visual progress bar and step icons, or edits the existing card in-place when called again with the same card_id.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        card_id: z.string().optional().describe("Stable ID to update the same card across calls"),
        message_id: z.number().int().optional().describe("Optional explicit message_id to edit"),
        title: z.string(),
        subtitle: z.string().optional(),
        percent: z.number().min(0).max(100).optional(),
        steps: z
          .array(
            z.object({
              label: z.string(),
              status: z.enum(["pending", "running", "done", "failed", "skipped"]),
              detail: z.string().optional()
            })
          )
          .min(1),
        footer: z.string().optional(),
        buttons: buttonRowsSchema
      }
    },
    async (args) => {
      const card = await telecraft.progress.upsert({
        chatId: args.chat_id,
        threadId: args.thread_id,
        replyToMessageId: args.reply_to_message_id,
        cardId: args.card_id,
        messageId: args.message_id,
        title: args.title,
        subtitle: args.subtitle,
        percent: args.percent,
        steps: args.steps,
        footer: args.footer,
        buttons: args.buttons
      });
      return jsonResult(card);
    }
  );

  // ---------------------------------------------------------------------------
  // 5-8: Messaging Tools
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_send_message",
    {
      title: "Send Rich Message",
      description:
        "Send a rich Markdown/HTML message with automatic >4000 char tag-safe chunking, CJK-aligned tables, spoilers (||secret||), expandable quotes (>> line), and optional inline buttons.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        text: z.string(),
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        buttons: buttonRowsSchema,
        disable_web_page_preview: z.boolean().optional(),
        protect_content: z.boolean().optional().describe("Prevent forwarding/saving of the message"),
        disable_notification: z.boolean().optional().describe("Send silently without notification sound")
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.messages.send({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          text: args.text,
          parseMode: args.parse_mode,
          buttons: args.buttons,
          disableWebPagePreview: args.disable_web_page_preview,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_edit_message",
    {
      title: "Edit Message",
      description: "Edit an existing bot message in-place with updated Markdown/HTML and inline buttons.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        message_id: z.number().int(),
        text: z.string(),
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        buttons: buttonRowsSchema,
        disable_web_page_preview: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.messages.edit({
          chatId: args.chat_id,
          messageId: args.message_id,
          text: args.text,
          parseMode: args.parse_mode,
          buttons: args.buttons,
          disableWebPagePreview: args.disable_web_page_preview
        })
      )
  );

  registerTool(
    "tg_delete_message",
    {
      title: "Delete Message",
      description: "Delete a message from the chat (e.g. cleanup temporary prompts).",
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        message_id: z.number().int()
      }
    },
    async (args) =>
      jsonResult({
        deleted: await telecraft.messages.delete({
          chatId: args.chat_id,
          messageId: args.message_id
        })
      })
  );

  registerTool(
    "tg_send_chat_action",
    {
      title: "Send Chat Action",
      description:
        "Show native Telegram status indicator in the chat header (typing, upload_photo, upload_document, record_voice, etc.).",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        action: z
          .enum([
            "typing",
            "upload_photo",
            "record_video",
            "upload_video",
            "record_voice",
            "upload_voice",
            "upload_document",
            "choose_sticker",
            "find_location",
            "record_video_note",
            "upload_video_note"
          ])
          .optional()
      }
    },
    async (args) =>
      jsonResult({
        ok: await telecraft.messages.sendChatAction({
          chatId: args.chat_id,
          threadId: args.thread_id,
          action: args.action
        })
      })
  );

  // ---------------------------------------------------------------------------
  // 9-12: Interactive Cards, Approvals, Choices & Wait
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_send_card",
    {
      title: "Send Structured Rich Card",
      description:
        "Send a structured card with badge, title, subtitle, Markdown body, key-value fields (supports inline layout), collapsible expandable details, footer, and inline keyboard buttons (callback, URL, copy_text, web_app).",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        badge: z.string().optional().describe("Leading emoji badge (e.g. '🚀', '🛡️', '✅')"),
        title: z.string(),
        subtitle: z.string().optional(),
        body: z.string().optional(),
        fields: z.array(fieldSchema).optional(),
        details: z.string().optional().describe("Rendered inside a collapsible <blockquote expandable>"),
        details_title: z.string().optional(),
        footer: z.string().optional(),
        buttons: buttonRowsSchema,
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        disable_web_page_preview: z.boolean().optional(),
        protect_content: z.boolean().optional(),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.ui.sendCard({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          badge: args.badge,
          title: args.title,
          subtitle: args.subtitle,
          body: args.body,
          fields: args.fields,
          details: args.details,
          detailsTitle: args.details_title,
          footer: args.footer,
          buttons: args.buttons,
          parseMode: args.parse_mode,
          disableWebPagePreview: args.disable_web_page_preview,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_ask_approval",
    {
      title: "Ask Human Approval",
      description:
        "Use before destructive, costly, or high-stakes actions. Sends a styled approval card with Approve/Reject (and optional extra) buttons, optional allowed_user_ids guard for group chats, waits for the user's tap, and automatically updates the card with the outcome.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        title: z.string(),
        body: z.string().optional(),
        fields: z.array(fieldSchema).optional(),
        details: z.string().optional(),
        approve_label: z.string().optional(),
        reject_label: z.string().optional(),
        extra_actions: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
        allowed_user_ids: z
          .array(z.number().int())
          .optional()
          .describe("Restrict approval taps to specific Telegram user IDs (unauthorized users see a toast)"),
        resolve_update_mode: z.enum(["edit", "keep"]).optional(),
        wait: z.boolean().optional().describe("Wait for button tap (default true)"),
        timeout_ms: z.number().int().positive().optional().describe("Timeout in ms (default 120000)"),
        protect_content: z.boolean().optional(),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.ui.askApproval({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          title: args.title,
          body: args.body,
          fields: args.fields,
          details: args.details,
          approveLabel: args.approve_label,
          rejectLabel: args.reject_label,
          extraActions: args.extra_actions,
          allowedUserIds: args.allowed_user_ids,
          resolveUpdateMode: args.resolve_update_mode,
          wait: args.wait,
          timeoutMs: args.timeout_ms,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_ask_choice",
    {
      title: "Ask User Choice via Inline Buttons",
      description:
        "Use instead of asking the user to type '1' or 'option A'. Renders a button grid and optionally waits for the user's selection, editing the message to confirm the choice.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        title: z.string(),
        body: z.string().optional(),
        options: z.array(z.object({ id: z.string(), label: z.string() })).min(1),
        columns: z.number().int().min(1).max(4).optional(),
        allowed_user_ids: z
          .array(z.number().int())
          .optional()
          .describe("Restrict selection taps to specific Telegram user IDs"),
        resolve_update_mode: z.enum(["edit", "keep"]).optional(),
        wait: z.boolean().optional(),
        timeout_ms: z.number().int().positive().optional(),
        protect_content: z.boolean().optional(),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.ui.askChoice({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          title: args.title,
          body: args.body,
          options: args.options,
          columns: args.columns,
          allowedUserIds: args.allowed_user_ids,
          resolveUpdateMode: args.resolve_update_mode,
          wait: args.wait,
          timeoutMs: args.timeout_ms,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_wait_for_event",
    {
      title: "Wait for Telegram Event",
      description:
        "Wait for the next incoming Telegram event matching filters (message reply, edited_message, callback_query, reaction, poll_answer, web_app_data, or stop_generation).",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        types: z
          .array(
            z.enum([
              "message",
              "edited_message",
              "callback_query",
              "reaction",
              "poll_answer",
              "web_app_data",
              "stop_generation"
            ])
          )
          .optional(),
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        message_id: z.number().int().optional(),
        callback_prefix: z.string().optional(),
        user_id: z.number().int().optional(),
        poll_id: z.string().optional(),
        timeout_ms: z.number().int().positive().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.events.waitForEvent(
          {
            types: args.types,
            chatId: args.chat_id,
            threadId: args.thread_id,
            messageId: args.message_id,
            callbackPrefix: args.callback_prefix,
            userId: args.user_id,
            pollId: args.poll_id
          },
          args.timeout_ms ?? 60_000
        )
      )
  );

  // ---------------------------------------------------------------------------
  // 13-15: Reactions, Events & Pinning
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_react",
    {
      title: "Set Emoji Reaction",
      description:
        "React to a message with an emoji (e.g. 👀 when reading, ⚡ while running, ✅ when done, 🔥/👍 for praise) or pass an empty array to clear reactions.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        message_id: z.number().int(),
        emojis: z.array(z.string()).default(["👍"]).describe("Unicode emojis (e.g. ['👀'] or ['✅'])"),
        is_big: z.boolean().optional().describe("Play big animated reaction effect")
      }
    },
    async (args) =>
      jsonResult({
        ok: await telecraft.messages.react({
          chatId: args.chat_id,
          messageId: args.message_id,
          emojis: args.emojis,
          isBig: args.is_big
        })
      })
  );

  registerTool(
    "tg_get_events",
    {
      title: "Get Recent Captured Events",
      description:
        "Inspect recent captured Telegram events (messages, edited_message, button clicks, emoji reactions, poll answers, Mini App web_app_data, stop_generation).",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        types: z
          .array(
            z.enum([
              "message",
              "edited_message",
              "callback_query",
              "reaction",
              "poll_answer",
              "web_app_data",
              "stop_generation"
            ])
          )
          .optional(),
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        limit: z.number().int().min(1).max(200).optional()
      }
    },
    async (args) =>
      jsonResult({
        events: telecraft.events.getRecentEvents(
          {
            types: args.types,
            chatId: args.chat_id,
            threadId: args.thread_id
          },
          args.limit ?? 30
        )
      })
  );

  registerTool(
    "tg_pin_message",
    {
      title: "Pin or Unpin Message",
      description: "Pin an important summary/dashboard card or unpin a message in the chat.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        message_id: z.number().int().optional(),
        action: z.enum(["pin", "unpin"]).default("pin"),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) => {
      if (args.action === "unpin") {
        return jsonResult({
          ok: await telecraft.messages.unpin({
            chatId: args.chat_id,
            messageId: args.message_id
          })
        });
      }
      if (args.message_id === undefined) {
        throw new Error("message_id is required when action is 'pin'");
      }
      return jsonResult({
        ok: await telecraft.messages.pin({
          chatId: args.chat_id,
          messageId: args.message_id,
          disableNotification: args.disable_notification
        })
      });
    }
  );

  // ---------------------------------------------------------------------------
  // 16-17: Polls & Quizzes
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_send_poll",
    {
      title: "Send Native Poll or Quiz",
      description:
        "Use for group decisions, multi-choice surveys, or interactive educational quizzes with explanations.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        question: z.string(),
        options: z.array(z.string()).min(2).max(10),
        is_anonymous: z.boolean().optional(),
        type: z.enum(["regular", "quiz"]).optional(),
        allows_multiple_answers: z.boolean().optional(),
        correct_option_id: z.number().int().min(0).optional().describe("0-based index for quiz"),
        explanation: z.string().optional().describe("Quiz explanation (supports Markdown)"),
        open_period: z.number().int().min(5).max(600).optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.polls.send({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          question: args.question,
          options: args.options,
          isAnonymous: args.is_anonymous,
          type: args.type,
          allowsMultipleAnswers: args.allows_multiple_answers,
          correctOptionId: args.correct_option_id,
          explanation: args.explanation,
          openPeriod: args.open_period
        })
      )
  );

  registerTool(
    "tg_stop_poll",
    {
      title: "Stop Poll and Tally Results",
      description: "Close an active poll and return vote counts and percentages.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        message_id: z.number().int()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.polls.stop({
          chatId: args.chat_id,
          messageId: args.message_id
        })
      )
  );

  // ---------------------------------------------------------------------------
  // 18-21: Forum Topics, Commands & Chat Info
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_create_topic",
    {
      title: "Create Forum Topic",
      description:
        "Use in supergroups with Topics enabled to spin up a dedicated workspace thread for a project, incident, or feature.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        name: z.string().min(1).max(128),
        icon_color: z
          .union([z.enum(["blue", "yellow", "violet", "green", "rose", "red"]), z.number().int()])
          .optional(),
        icon_custom_emoji_id: z.string().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.topics.create({
          chatId: args.chat_id,
          name: args.name,
          iconColor: args.icon_color,
          iconCustomEmojiId: args.icon_custom_emoji_id
        })
      )
  );

  registerTool(
    "tg_manage_topic",
    {
      title: "Manage Forum Topic",
      description: "Edit, close, reopen, or delete a Telegram forum topic by thread_id.",
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int(),
        action: z.enum(["edit", "close", "reopen", "delete"]),
        name: z.string().optional(),
        icon_custom_emoji_id: z.string().optional()
      }
    },
    async (args) => {
      switch (args.action) {
        case "edit":
          return jsonResult({
            ok: await telecraft.topics.edit({
              chatId: args.chat_id,
              threadId: args.thread_id,
              name: args.name,
              iconCustomEmojiId: args.icon_custom_emoji_id
            })
          });
        case "close":
          return jsonResult({
            ok: await telecraft.topics.close({ chatId: args.chat_id, threadId: args.thread_id })
          });
        case "reopen":
          return jsonResult({
            ok: await telecraft.topics.reopen({ chatId: args.chat_id, threadId: args.thread_id })
          });
        case "delete":
          return jsonResult({
            ok: await telecraft.topics.delete({ chatId: args.chat_id, threadId: args.thread_id })
          });
      }
    }
  );

  registerTool(
    "tg_set_commands",
    {
      title: "Set Bot Slash Command Menu",
      description:
        "Register Telegram's native `/` command menu so users can autocomplete your agent's capabilities.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        commands: z.array(
          z.object({
            command: z.string().describe("Lowercase command name without leading /"),
            description: z.string().min(3).max(256)
          })
        ),
        scope: z
          .enum(["default", "all_private_chats", "all_group_chats", "all_chat_administrators"])
          .optional(),
        chat_id: chatIdSchema,
        language_code: z.string().optional()
      }
    },
    async (args) =>
      jsonResult({
        ok: await telecraft.messages.setCommands({
          commands: args.commands,
          scope: args.scope,
          chatId: args.chat_id,
          languageCode: args.language_code
        })
      })
  );

  registerTool(
    "tg_get_chat_info",
    {
      title: "Get Bot & Chat Metadata",
      description:
        "Inspect bot profile (getMe) and target chat metadata (is_forum, title, type, permissions) to adapt UX appropriately.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema
      }
    },
    async (args) => jsonResult(await telecraft.messages.getChatInfo(args.chat_id))
  );

  // ---------------------------------------------------------------------------
  // 22-24: Media, Albums & Mini Apps
  // ---------------------------------------------------------------------------
  registerTool(
    "tg_send_media",
    {
      title: "Send Media or File",
      description:
        "Send a photo, document, audio, voice note, video, or sticker from a local file path, HTTPS URL, data:/base64: URI, or Telegram file_id, with optional spoiler blur and tag-safe Markdown caption.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        type: z.enum(["photo", "document", "audio", "voice", "video", "sticker"]),
        source: z.string().describe("Local file path, HTTP(S) URL, data:/base64: URI, or Telegram file_id"),
        filename: z.string().optional(),
        caption: z.string().optional(),
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        has_spoiler: z.boolean().optional(),
        buttons: buttonRowsSchema,
        protect_content: z.boolean().optional(),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.media.send({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          type: args.type,
          source: args.source,
          filename: args.filename,
          caption: args.caption,
          parseMode: args.parse_mode,
          hasSpoiler: args.has_spoiler,
          buttons: args.buttons,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_send_album",
    {
      title: "Send Grouped Media Album",
      description: "Send 2-10 photos/videos/documents/audio files grouped cleanly as a Telegram album.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        items: z
          .array(
            z.object({
              type: z.enum(["photo", "video", "document", "audio"]),
              source: z.string(),
              filename: z.string().optional(),
              caption: z.string().optional(),
              has_spoiler: z.boolean().optional()
            })
          )
          .min(2)
          .max(10),
        parse_mode: z.enum(["markdown", "html", "plain"]).optional(),
        protect_content: z.boolean().optional(),
        disable_notification: z.boolean().optional()
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.media.sendAlbum({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          items: args.items.map((it) => ({
            type: it.type,
            source: it.source,
            filename: it.filename,
            caption: it.caption,
            hasSpoiler: it.has_spoiler
          })),
          parseMode: args.parse_mode,
          protectContent: args.protect_content,
          disableNotification: args.disable_notification
        })
      )
  );

  registerTool(
    "tg_miniapp_launch",
    {
      title: "Launch Interactive Telegram Mini App",
      description:
        "Spin up a Telegram-themed WebApp page for rich artifacts, dynamic JSON forms, visual diff approvals, or KPI dashboards, and send a button to open it directly inside Telegram. Set wait: true to await user submission directly.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        chat_id: chatIdSchema,
        thread_id: z.number().int().optional(),
        reply_to_message_id: z.number().int().optional(),
        message_text: z.string().optional(),
        button_text: z.string().optional(),
        attach_to_menu: z.boolean().optional(),
        wait: z.boolean().optional().describe("Wait for user submission via /api/submit or web_app_data"),
        timeout_ms: z.number().int().positive().optional().describe("Timeout in ms when wait is true (default 120000)"),
        spec: z.discriminatedUnion("kind", [
          z.object({
            kind: z.literal("artifact"),
            title: z.string(),
            subtitle: z.string().optional(),
            format: z.enum(["markdown", "code", "json", "html"]),
            content: z.string(),
            language: z.string().optional()
          }),
          z.object({
            kind: z.literal("form"),
            title: z.string(),
            subtitle: z.string().optional(),
            submitLabel: z.string().optional(),
            fields: z.array(
              z.object({
                name: z.string(),
                label: z.string(),
                type: z.enum(["text", "textarea", "number", "select", "checkbox", "date"]),
                required: z.boolean().optional(),
                placeholder: z.string().optional(),
                defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
                options: z.array(z.object({ label: z.string(), value: z.string() })).optional()
              })
            )
          }),
          z.object({
            kind: z.literal("approval_diff"),
            title: z.string(),
            subtitle: z.string().optional(),
            summary: z.string().optional(),
            filePath: z.string().optional(),
            diff: z.string(),
            metadata: z.record(z.string()).optional()
          }),
          z.object({
            kind: z.literal("dashboard"),
            title: z.string(),
            subtitle: z.string().optional(),
            metrics: z.array(
              z.object({
                label: z.string(),
                value: z.string(),
                delta: z.string().optional(),
                tone: z.enum(["neutral", "ok", "warn", "danger"]).optional()
              })
            ),
            rows: z
              .array(
                z.object({
                  label: z.string(),
                  value: z.string(),
                  status: z.string().optional()
                })
              )
              .optional(),
            actions: z
              .array(
                z.object({
                  id: z.string(),
                  label: z.string(),
                  style: z.enum(["primary", "secondary", "ok", "danger"]).optional()
                })
              )
              .optional()
          })
        ])
      }
    },
    async (args) =>
      jsonResult(
        await telecraft.miniApp.launch({
          chatId: args.chat_id,
          threadId: args.thread_id,
          replyToMessageId: args.reply_to_message_id,
          messageText: args.message_text,
          buttonText: args.button_text,
          attachToMenu: args.attach_to_menu,
          wait: args.wait,
          timeoutMs: args.timeout_ms,
          spec: args.spec as MiniAppSpec
        })
      )
  );

  // ---------------------------------------------------------------------------
  // MCP Prompts (Agent UX Recipes & Guidelines)
  // ---------------------------------------------------------------------------
  registerPrompt(
    "telegram_ux_guide",
    {
      title: "TeleCraft Telegram UX Playbook",
      description: "Decision matrix, recipes, and formatting guide tailored to the active TeleCraft edition."
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildPlaybookForProfile(activeProfile)
          }
        }
      ]
    })
  );

  registerPrompt(
    "ux_pattern_thinking_answer",
    {
      title: "Thinking Stream + Collapsible Thought Trace",
      description: "Step-by-step recipe for live thinking indicators and collapsible thought answers.",
      argsSchema: {
        task: z.string().optional().describe("What the agent is working on")
      }
    },
    async (args) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `When handling "${args.task ?? "a user question"}":\n1. Call tg_thinking_start with react: "👀" and an appropriate status ("searching" | "coding" | "thinking").\n2. Call tg_thinking_update as you gather facts or stream partial text.\n3. Call tg_thinking_finish with show_thinking: "expandable", react_emoji: "✅", and optional follow-up buttons.`
          }
        }
      ]
    })
  );

  registerPrompt(
    "ux_pattern_approval_gate",
    {
      title: "Human Approval Gate Pattern",
      description: "Safely gate destructive or high-impact operations behind an interactive Telegram approval card."
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Before executing any destructive or production-impacting action, call tg_ask_approval with a concise title, risk/environment fields, inspectable details, and wait: true. Proceed ONLY if approved === true."
          }
        }
      ]
    })
  );

  registerPrompt(
    "ux_pattern_task_progress",
    {
      title: "Live Task Progress Tracker Pattern",
      description: "Keep long multi-step workflows inside a single clean live-updating progress card."
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Pick a stable card_id (e.g. 'pipeline-123') and call tg_progress_card at the start and after each milestone so the user sees one crisp progress bar card instead of spammy status messages."
          }
        }
      ]
    })
  );

  registerPrompt(
    "ux_pattern_decision_poll",
    {
      title: "Group Decision Poll / Quiz Pattern",
      description: "Use native Telegram polls for team voting or quizzes with explanations."
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "When multiple users need to vote or learn, call tg_send_poll (regular for voting, quiz with correct_option_id + explanation for interactive learning). Use tg_stop_poll when ready to summarize results."
          }
        }
      ]
    })
  );

  registerPrompt(
    "ux_pattern_topic_workspace",
    {
      title: "Forum Topic Workspace Pattern",
      description: "Isolate long-lived projects into dedicated Telegram Forum Topics."
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "In forum-enabled supergroups (check tg_get_chat_info), call tg_create_topic to create a dedicated thread, then pass thread_id on every subsequent tg_send_card, tg_thinking_start, and tg_progress_card call."
          }
        }
      ]
    })
  );

  // ---------------------------------------------------------------------------
  // 5 MCP Resources
  // ---------------------------------------------------------------------------
  server.registerResource(
    "profiles",
    "telecraft://playbook/profiles",
    {
      title: "TeleCraft 3 Editions & Active Profile",
      description: "Overview of Minimal (7 tools), Standard (16 tools), and Full (24 tools) plus currently active profile.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: `${PROFILES_OVERVIEW_MD}\n\nActive Profile: **${PROFILE_SPECS[activeProfile].label}** (${enabledTools.size} tools enabled: ${[...enabledTools].join(", ")})`
        }
      ]
    })
  );
  server.registerResource(
    "decision-matrix",
    "telecraft://playbook/decision-matrix",
    {
      title: "TeleCraft UX Decision Matrix",
      description: "Decision table mapping agent situations to the ideal Telegram native UX tool.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: UX_DECISION_MATRIX_MD
        }
      ]
    })
  );

  server.registerResource(
    "examples",
    "telecraft://playbook/examples",
    {
      title: "TeleCraft 10 Concrete UX Recipes",
      description: "Ready-to-use tool-call recipes for smart Telegram agents.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: UX_EXAMPLES_MD
        }
      ]
    })
  );

  server.registerResource(
    "formatting",
    "telecraft://playbook/formatting",
    {
      title: "TeleCraft Telegram Formatting Guide",
      description: "Supported Markdown/HTML tags including expandable blockquotes, spoilers, and tables.",
      mimeType: "text/markdown"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/markdown",
          text: FORMATTING_GUIDE_MD
        }
      ]
    })
  );

  server.registerResource(
    "recent-events",
    "telecraft://runtime/recent-events",
    {
      title: "Recent Telegram Runtime Events",
      description: "JSON snapshot of the latest captured messages, clicks, reactions, and poll answers.",
      mimeType: "application/json"
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(telecraft.events.getRecentEvents({}, 50), null, 2)
        }
      ]
    })
  );

  return server;
}
