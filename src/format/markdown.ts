/**
 * Escape HTML special characters for Telegram HTML parse_mode.
 */
export function escapeHtml(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Unescape minimal HTML entities back to plain text.
 */
export function stripHtml(html: string): string {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|blockquote|tg-spoiler|a)(?:\s[^>]*)?>/gi, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/**
 * Wrap a title and body inside a Telegram Bot API <blockquote expandable> block.
 */
export function buildExpandableQuote(title: string, body: string): string {
  const cleanTitle = escapeHtml(title.trim());
  const cleanBody = escapeHtml(body.trim());
  if (!cleanTitle) {
    return `<blockquote expandable>${cleanBody}</blockquote>`;
  }
  return `<blockquote expandable><b>${cleanTitle}</b>\n${cleanBody}</blockquote>`;
}

function isWideCodePoint(cp: number): boolean {
  return (
    cp >= 0x1100 &&
    (cp <= 0x115f || // Hangul Jamo
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) || // CJK Radicals .. Yi
      (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul Syllables
      (cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility Ideographs
      (cp >= 0xfe10 && cp <= 0xfe19) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) || // Fullwidth Forms
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1fbff) || // Emoji & Symbols
      (cp >= 0x20000 && cp <= 0x3fffd))
  );
}

/**
 * Compute approximate terminal/monospace display column width (CJK & Emoji = 2, ASCII = 1).
 */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of String(text ?? "")) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    // Skip zero-width joiners / variation selectors / combining marks
    if (
      cp === 0x200d ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      (cp >= 0x0300 && cp <= 0x036f)
    ) {
      continue;
    }
    width += isWideCodePoint(cp) ? 2 : 1;
  }
  return width;
}

function padDisplayEnd(text: string, targetWidth: number): string {
  const w = displayWidth(text);
  return w >= targetWidth ? text : text + " ".repeat(targetWidth - w);
}

function formatMarkdownTable(lines: string[]): string {
  const rows = lines
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim())
    )
    .filter((cells, idx) => {
      if (idx === 1 && cells.every((c) => /^:?-{2,}:?$/.test(c))) {
        return false;
      }
      return true;
    });

  if (rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: colCount }, (_, col) =>
    Math.max(...rows.map((r) => displayWidth(r[col] ?? "")), 1)
  );

  const formattedRows = rows.map((row) =>
    Array.from({ length: colCount }, (_, col) => padDisplayEnd(row[col] ?? "", widths[col])).join(" | ")
  );
  if (formattedRows.length > 1) {
    const sep = widths.map((w) => "-".repeat(w)).join("-+-");
    formattedRows.splice(1, 0, sep);
  }
  return `<pre>${escapeHtml(formattedRows.join("\n"))}</pre>`;
}

function convertInlineFormatting(escapedLine: string, inlineCodes: string[]): string {
  let out = escapedLine;

  // Links: [label](https://...) — supports single-level balanced parens (e.g. Wikipedia URLs)
  out = out.replace(
    /\[([^\]]+)\]\(((?:https?:\/\/|tg:\/\/)(?:[^\s()]+|\([^\s()]*\))+)\)/g,
    (_m, label, url) => `<a href="${url}">${label}</a>`
  );

  // Spoilers: ||hidden||
  out = out.replace(/\|\|(.+?)\|\|/g, "<tg-spoiler>$1</tg-spoiler>");

  // Bold + Italic: ***text***
  out = out.replace(/\*\*\*(.+?)\*\*\*/g, "<b><i>$1</i></b>");

  // Bold: **text** or __text__
  out = out.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  out = out.replace(/__(.+?)__/g, "<b>$1</b>");

  // Strikethrough: ~~text~~
  out = out.replace(/~~(.+?)~~/g, "<s>$1</s>");

  // Italic: *text* or word-boundary-safe _text_ (avoids snake_case_identifiers)
  out = out.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<i>$2</i>");
  out = out.replace(/(^|[^\w\\])_([^_\n]+?)_(?![\w])/g, "$1<i>$2</i>");

  // Restore inline code placeholders
  out = out.replace(/\u0000INLINECODE(\d+)\u0000/g, (_m, idx) => inlineCodes[Number(idx)] ?? "");

  return out;
}

/**
 * Convert rich Markdown (including tables, spoilers, fenced code, >> expandable quotes,
 * and <thinking>...</thinking> blocks) into Telegram-safe HTML.
 */
export function markdownToTelegramHtml(md: string): string {
  const input = String(md ?? "").replace(/\r\n/g, "\n");
  if (!input.trim()) return "";

  const blocks: string[] = [];
  const stashBlock = (html: string): string => {
    const id = blocks.length;
    blocks.push(html);
    return `\u0000BLOCK${id}\u0000`;
  };

  // 1. Extract fenced code blocks FIRST (``` or ~~~) so code examples containing <thinking> aren't mangled
  let text = input.replace(
    /(```|~~~)([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)\1/g,
    (_m, _fence, lang, code) => {
      const cleanCode = escapeHtml(String(code).replace(/\n$/, ""));
      if (lang) {
        return stashBlock(`<pre><code class="language-${escapeHtml(lang)}">${cleanCode}</code></pre>`);
      }
      return stashBlock(`<pre>${cleanCode}</pre>`);
    }
  );

  // 2. Extract <thinking>...</thinking> blocks into expandable blockquotes
  text = text.replace(/<thinking>([\s\S]*?)<\/thinking>/gi, (_m, inner) => {
    return stashBlock(buildExpandableQuote("💭 Thought process", inner));
  });

  // 3. Process line-by-line for tables, expandable blockquotes (>>), normal blockquotes (>), headings, lists
  const lines = text.split("\n");
  const outLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check stashed block placeholder alone on a line
    if (/^\s*\u0000BLOCK\d+\u0000\s*$/.test(line)) {
      outLines.push(line.trim());
      continue;
    }

    // Markdown table detection: line has pipes and next line is |---|
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const tableLines = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        tableLines.push(lines[i]);
        i++;
      }
      i--; // compensate loop increment
      outLines.push(formatMarkdownTable(tableLines));
      continue;
    }

    // Expandable blockquote: consecutive >> lines
    if (/^\s*>>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>>\s?/, ""));
        i++;
      }
      i--;
      const renderedInner = quoteLines.map((ql) => renderInlineLine(ql)).join("\n");
      outLines.push(`<blockquote expandable>${renderedInner}</blockquote>`);
      continue;
    }

    // Standard blockquote: consecutive > lines (excluding >>)
    if (/^\s*>\s?/.test(line) && !/^\s*>>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]) && !/^\s*>>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      i--;
      const renderedInner = quoteLines.map((ql) => renderInlineLine(ql)).join("\n");
      outLines.push(`<blockquote>${renderedInner}</blockquote>`);
      continue;
    }

    // Headings: # Title
    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      outLines.push(`<b>${renderInlineLine(headingMatch[2].trim())}</b>`);
      continue;
    }

    // Task list items
    const taskChecked = line.match(/^\s*[-*]\s+\[x\]\s+(.+)$/i);
    if (taskChecked) {
      outLines.push(`✅ ${renderInlineLine(taskChecked[1])}`);
      continue;
    }
    const taskUnchecked = line.match(/^\s*[-*]\s+\[\s\]\s+(.+)$/);
    if (taskUnchecked) {
      outLines.push(`⬜ ${renderInlineLine(taskUnchecked[1])}`);
      continue;
    }

    // Bullet list items
    const bulletMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length >= 2 ? "  " : "";
      outLines.push(`${indent}• ${renderInlineLine(bulletMatch[2])}`);
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      outLines.push("──────────");
      continue;
    }

    outLines.push(renderInlineLine(line));
  }

  let finalHtml = outLines.join("\n");
  finalHtml = finalHtml.replace(/\u0000BLOCK(\d+)\u0000/g, (_m, idx) => blocks[Number(idx)] ?? "");
  return finalHtml;
}

function renderInlineLine(rawLine: string): string {
  const inlineCodes: string[] = [];
  const withCodePlaceholders = rawLine.replace(/`([^`\n]+)`/g, (_m, code) => {
    const id = inlineCodes.length;
    inlineCodes.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000INLINECODE${id}\u0000`;
  });

  // Preserve explicit <u>...</u> or <b>...</b>? Escape everything first, then allow safe inline markdown.
  const escaped = escapeHtml(withCodePlaceholders);
  return convertInlineFormatting(escaped, inlineCodes);
}
