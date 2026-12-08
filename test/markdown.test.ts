import { describe, expect, it } from "vitest";
import { chunkTelegramHtml, truncateTelegramHtml } from "../src/format/chunker.js";
import { displayWidth, escapeHtml, markdownToTelegramHtml, stripHtml } from "../src/format/markdown.js";

describe("markdownToTelegramHtml", () => {
  it("converts bold, italic, bold-italic, strikethrough, inline code, links, and spoilers", () => {
    const md =
      "**Bold** ***Both*** *italic* _under_ snake_case_var ~~old~~ `const x = 1 < 2` [Docs](https://en.wikipedia.org/wiki/Type_(biology)) ||secret||";
    const html = markdownToTelegramHtml(md);

    expect(html).toContain("<b>Bold</b>");
    expect(html).toContain("<b><i>Both</i></b>");
    expect(html).toContain("<i>italic</i>");
    expect(html).toContain("<i>under</i>");
    expect(html).toContain("snake_case_var");
    expect(html).not.toContain("<i>case</i>");
    expect(html).toContain("<s>old</s>");
    expect(html).toContain("<code>const x = 1 &lt; 2</code>");
    expect(html).toContain('<a href="https://en.wikipedia.org/wiki/Type_(biology)">Docs</a>');
    expect(html).toContain("<tg-spoiler>secret</tg-spoiler>");
  });

  it("protects fenced code blocks (including literal <thinking>) and aligns CJK/Korean Markdown tables", () => {
    const md = [
      "```ts",
      "const a = 1 ** 2;",
      "// <thinking>literal code</thinking>",
      "```",
      "",
      "| 서비스 | 상태 |",
      "| --- | --- |",
      "| API | 정상 |"
    ].join("\n");

    const html = markdownToTelegramHtml(md);
    expect(html).toContain(
      '<pre><code class="language-ts">const a = 1 ** 2;\n// &lt;thinking&gt;literal code&lt;/thinking&gt;</code></pre>'
    );
    expect(html).not.toContain("<blockquote expandable>");
    // "서비스" has displayWidth 6, "API" has displayWidth 3 -> padded by 3 spaces
    expect(displayWidth("서비스")).toBe(6);
    expect(html).toContain("<pre>서비스 | 상태\n-------+-----\nAPI    | 정상</pre>");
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

describe("chunkTelegramHtml & truncateTelegramHtml", () => {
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

  it("truncates HTML safely within caption limits with balanced closing tags", () => {
    const html = `<b>${"hello world ".repeat(120)}</b>`;
    const truncated = truncateTelegramHtml(html, 200);
    expect(truncated.length).toBeLessThanOrEqual(200);
    expect(truncated.endsWith("…</b>")).toBe(true);
    expect((truncated.match(/<b>/g) || []).length).toBe(1);
    expect((truncated.match(/<\/b>/g) || []).length).toBe(1);
  });
});
