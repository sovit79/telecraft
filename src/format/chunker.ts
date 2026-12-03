interface OpenTag {
  name: string;
  openRaw: string;
}

const VOID_OR_IGNORED = new Set(["br", "hr", "img"]);

function scanOpenTags(fragment: string, initialStack: OpenTag[] = []): OpenTag[] {
  const stack = [...initialStack];
  const tagRegex = /<\/?([a-zA-Z0-9-]+)(?:\s[^>]*)?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(fragment)) !== null) {
    const full = match[0];
    const name = match[1].toLowerCase();
    if (VOID_OR_IGNORED.has(name) || full.endsWith("/>")) continue;

    if (full.startsWith("</")) {
      // Pop matching tag from top if present
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          stack.splice(i, 1);
          break;
        }
      }
    } else {
      stack.push({ name, openRaw: full });
    }
  }
  return stack;
}

function findSafeSplitPoint(text: string, maxSliceLen: number): number {
  const candidate = text.slice(0, maxSliceLen);
  let idx = candidate.lastIndexOf("\n\n");
  if (idx < maxSliceLen * 0.35) {
    idx = candidate.lastIndexOf("\n");
  }
  if (idx < maxSliceLen * 0.35) {
    idx = candidate.lastIndexOf(" ");
  }
  if (idx <= 0) {
    idx = maxSliceLen;
  }

  // Ensure we don't split inside an HTML tag "<...>" or HTML entity "&...;"
  const lastOpenLt = candidate.lastIndexOf("<", idx);
  const lastCloseGt = candidate.lastIndexOf(">", idx);
  if (lastOpenLt > lastCloseGt && lastOpenLt > 0) {
    idx = lastOpenLt;
  }
  const lastAmp = candidate.lastIndexOf("&", idx);
  const lastSemi = candidate.lastIndexOf(";", idx);
  if (lastAmp > lastSemi && idx - lastAmp < 12 && lastAmp > 0) {
    idx = lastAmp;
  }

  return idx > 0 ? idx : maxSliceLen;
}

/**
 * Split Telegram HTML into chunks <= maxLen while preserving valid HTML tags across chunk boundaries.
 */
export function chunkTelegramHtml(html: string, maxLen = 4000): string[] {
  const str = String(html ?? "");
  if (str.length <= maxLen) return [str];

  const chunks: string[] = [];
  let remaining = str;
  let openStack: OpenTag[] = [];

  while (remaining.length > 0) {
    const reopenPrefix = openStack.map((t) => t.openRaw).join("");
    // Reserve worst-case space for closing tags at end of this chunk
    const reserveClose = openStack.reduce((acc, t) => acc + t.name.length + 3, 0) + 64;
    const budget = Math.max(200, maxLen - reopenPrefix.length - reserveClose);

    if (reopenPrefix.length + remaining.length <= maxLen) {
      const full = reopenPrefix + remaining;
      const finalOpen = scanOpenTags(remaining, openStack);
      const closing = [...finalOpen].reverse().map((t) => `</${t.name}>`).join("");
      chunks.push(full + closing);
      break;
    }

    const splitAt = findSafeSplitPoint(remaining, budget);
    const slice = remaining.slice(0, splitAt).trimEnd();
    const afterSplitStack = scanOpenTags(slice, openStack);
    const closingTags = [...afterSplitStack]
      .reverse()
      .map((t) => `</${t.name}>`)
      .join("");

    chunks.push(reopenPrefix + slice + closingTags);

    remaining = remaining.slice(splitAt).trimStart();
    openStack = afterSplitStack;
  }

  return chunks.filter((c) => c.length > 0);
}
