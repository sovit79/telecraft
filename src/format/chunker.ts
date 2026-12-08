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
  const limit = Math.max(1, Math.min(maxSliceLen, text.length));
  const candidate = text.slice(0, limit);
  let idx = candidate.lastIndexOf("\n\n");
  if (idx < limit * 0.35) {
    idx = candidate.lastIndexOf("\n");
  }
  if (idx < limit * 0.35) {
    idx = candidate.lastIndexOf(" ");
  }
  if (idx <= 0) {
    idx = limit;
  }

  // Ensure we don't split inside an HTML tag "<...>" or HTML entity "&...;"
  const checkStr = candidate.slice(0, idx);
  const lastOpenLt = checkStr.lastIndexOf("<");
  const lastCloseGt = checkStr.lastIndexOf(">");
  if (lastOpenLt > lastCloseGt && lastOpenLt > 0) {
    idx = lastOpenLt;
  }
  const checkEntity = candidate.slice(0, idx);
  const lastAmp = checkEntity.lastIndexOf("&");
  const lastSemi = checkEntity.lastIndexOf(";");
  if (lastAmp > lastSemi && idx - lastAmp < 12 && lastAmp > 0) {
    idx = lastAmp;
  }

  return idx > 0 ? idx : limit;
}

function buildClosingTags(stack: OpenTag[]): string {
  return [...stack]
    .reverse()
    .map((t) => `</${t.name}>`)
    .join("");
}

/**
 * Split Telegram HTML into chunks <= maxLen while preserving valid HTML tags across chunk boundaries.
 */
export function chunkTelegramHtml(html: string, maxLen = 4000): string[] {
  const str = String(html ?? "");
  const effectiveMax = Math.max(64, maxLen);
  if (str.length <= effectiveMax) return [str];

  const chunks: string[] = [];
  let remaining = str;
  let openStack: OpenTag[] = [];

  while (remaining.length > 0) {
    const reopenPrefix = openStack.map((t) => t.openRaw).join("");
    const currentCloseLen = openStack.reduce((acc, t) => acc + t.name.length + 3, 0);

    // Check if everything remaining fits in one final chunk (accounting for any unclosed tags)
    if (reopenPrefix.length + remaining.length + currentCloseLen <= effectiveMax) {
      const finalOpen = scanOpenTags(remaining, openStack);
      const closing = buildClosingTags(finalOpen);
      if (reopenPrefix.length + remaining.length + closing.length <= effectiveMax) {
        chunks.push(reopenPrefix + remaining + closing);
        break;
      }
    }

    const reserveClose = currentCloseLen + 48;
    let budget = Math.max(32, effectiveMax - reopenPrefix.length - reserveClose);
    let splitAt = findSafeSplitPoint(remaining, budget);
    let slice = remaining.slice(0, splitAt).trimEnd();
    let afterSplitStack = scanOpenTags(slice, openStack);
    let closingTags = buildClosingTags(afterSplitStack);

    // Guarantee chunk strictly obeys <= effectiveMax even if new tags opened inside slice
    let safetyIters = 0;
    while (
      reopenPrefix.length + slice.length + closingTags.length > effectiveMax &&
      budget > 16 &&
      safetyIters < 6
    ) {
      safetyIters++;
      const overflow = reopenPrefix.length + slice.length + closingTags.length - effectiveMax;
      budget = Math.max(16, splitAt - overflow - 8);
      splitAt = findSafeSplitPoint(remaining, budget);
      slice = remaining.slice(0, splitAt).trimEnd();
      afterSplitStack = scanOpenTags(slice, openStack);
      closingTags = buildClosingTags(afterSplitStack);
    }

    // Guarantee forward progress even on pathological input
    if (splitAt <= 0) {
      splitAt = Math.min(remaining.length, Math.max(1, budget));
      slice = remaining.slice(0, splitAt);
      afterSplitStack = scanOpenTags(slice, openStack);
      closingTags = buildClosingTags(afterSplitStack);
    }

    if (slice.length > 0) {
      chunks.push(reopenPrefix + slice + closingTags);
    }

    const nextRemaining = remaining.slice(splitAt).trimStart();
    if (nextRemaining.length === remaining.length) {
      // Prevent infinite loop if trimStart didn't advance
      remaining = remaining.slice(Math.max(1, splitAt));
    } else {
      remaining = nextRemaining;
    }
    openStack = afterSplitStack;
  }

  return chunks.filter((c) => c.length > 0);
}

/**
 * Truncate Telegram HTML safely to <= maxLen characters without breaking tags or entities,
 * appending an ellipsis if truncated.
 */
export function truncateTelegramHtml(html: string, maxLen = 1020, suffix = "…"): string {
  const str = String(html ?? "");
  if (str.length <= maxLen) return str;

  const chunks = chunkTelegramHtml(str, Math.max(64, maxLen - suffix.length));
  const first = chunks[0] ?? "";
  if (!first) return "";

  // Insert suffix before trailing closing tags so HTML remains well-formed
  const trailingCloseMatch = first.match(/(<\/[a-zA-Z0-9-]+>)+$/);
  if (trailingCloseMatch && trailingCloseMatch.index !== undefined) {
    const body = first.slice(0, trailingCloseMatch.index);
    const closes = trailingCloseMatch[0];
    const candidate = `${body}${suffix}${closes}`;
    if (candidate.length <= maxLen) {
      return candidate;
    }
  }
  return first.length + suffix.length <= maxLen ? `${first}${suffix}` : first;
}
