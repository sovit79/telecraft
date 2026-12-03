import { describe, expect, it } from "vitest";
import { chunkTelegramHtml } from "../src/format/chunker.js";
import { escapeHtml, markdownToTelegramHtml, stripHtml } from "../src/format/markdown.js";

describe("markdownToTelegramHtml", () => {
  it("converts bold, italic, strikethrough, inline code, links, and spoilers", () => {
    const md =
      "**Bold** *italic* ~~old~~ `const x = 1 < 2` [Docs](https://example.com) ||secret||";
    const html = markdownToTelegramHtml(md);

    expect(html).toContain("<b>Bold</b>");
    expect(html).toContain("<i>italic</i>");
    expect(html).toContain("<s>old</s>");
    expect(html).toContain("<code>const x = 1 &lt; 2</code>");
    expect(html).toContain('<a href="https://example.com">Docs</a>');
    expect(html).toContain("<tg-spoiler>secret</tg-spoiler>");
  });

  it("protects fenced code blocks and formats Markdown tables inside <pre>", () => {
    const md = [
      "```ts",
      "const a = 1 ** 2;",
      "```",
      "",
      "| Name | Status |",
      "| --- | --- |",
      "| API | OK |"
    ].join("\n");

    const html = markdownToTelegramHtml(md);
    expect(html).toContain('<pre><code class="language-ts">const a = 1 ** 2;</code></pre>');
    expect(html).toContain("<pre>Name | Status\n-----+-------\nAPI  | OK    </pre>");
  });

  it("renders >> lines and <thinking> blocks as <blockquote expandable>", () => {
    const md = [
      "<thinking>",
      "Step 1 <check>",
      "Step 2",
      "</thinking>",
      "",
      ">> Line A",
      ">> Line B",
      "",
      "> Normal quote"
    ].join("\n");

    const html = markdownToTelegramHtml(md);
    expect(html).toContain("<blockquote expandable><b>💭 Thought process</b>\nStep 1 &lt;check&gt;\nStep 2</blockquote>");
    expect(html).toContain("<blockquote expandable>Line A\nLine B</blockquote>");
    expect(html).toContain("<blockquote>Normal quote</blockquote>");
  });

  it("roundtrips escapeHtml and stripHtml", () => {
    expect(stripHtml("<b>Hi &amp; &lt;all&gt;</b>")).toBe("Hi & <all>");
    expect(escapeHtml('a & "b"')).toBe("a &amp; &quot;b&quot;");
  });
});

describe("chunkTelegramHtml", () => {
  it("splits long HTML without leaving unclosed tags across chunks", () => {
    const line = "Item with <b>bold text</b> and <code>inline</code> payload. ";
    const longHtml = `<blockquote expandable>${line.repeat(120)}</blockquote>`;

    const chunks = chunkTelegramHtml(longHtml, 900);
    expect(chunks.length).toBeGreaterThan(2);

    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(900);
      const opens = (chunk.match(/<blockquote\b/g) || []).length;
      const closes = (chunk.match(/<\/blockquote>/g) || []).length;
      expect(opens).toBe(closes);
    }
  });
});
