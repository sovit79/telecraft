import { escapeHtml, markdownToTelegramHtml } from "../format/markdown.js";
import type { MiniAppSpec } from "../types.js";

/**
 * Safely serialize JSON for inline <script> blocks, preventing </script> breakout and U+2028/2029 errors.
 */
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function renderBasePage(
  title: string,
  subtitle: string | undefined,
  bodyHtml: string,
  scriptJs: string,
  meta: { appId: string; submitToken?: string }
): string {
  const safeTitle = escapeHtml(title);
  const safeSubtitle = subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : "";
  const safeAppId = safeJsonForScript(meta.appId);
  const safeToken = safeJsonForScript(meta.submitToken ?? "");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>${safeTitle}</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    :root {
      --bg: var(--tg-theme-bg-color, #0f172a);
      --secondary-bg: var(--tg-theme-secondary-bg-color, #1e293b);
      --text: var(--tg-theme-text-color, #f8fafc);
      --hint: var(--tg-theme-hint-color, #94a3b8);
      --accent: var(--tg-theme-button-color, #38bdf8);
      --accent-text: var(--tg-theme-button-text-color, #0f172a);
      --border: rgba(148, 163, 184, 0.22);
      --ok: #22c55e;
      --warn: #f59e0b;
      --danger: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 16px 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 780px; margin: 0 auto; }
    .header { margin-bottom: 16px; }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 3px 8px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--accent) 20%, transparent);
      color: var(--accent);
      margin-bottom: 8px;
    }
    h1 { font-size: 20px; margin: 0 0 4px 0; }
    .subtitle { margin: 0; font-size: 13px; color: var(--hint); }
    .card {
      background: var(--secondary-bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 14px;
    }
    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
      font-size: 12px;
      color: var(--hint);
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid var(--border);
    }
    .pill.ok { color: #86efac; border-color: rgba(34, 197, 94, 0.35); background: rgba(34, 197, 94, 0.12); }
    .pill.danger { color: #fca5a5; border-color: rgba(239, 68, 68, 0.35); background: rgba(239, 68, 68, 0.12); }
    .pill.warn { color: #fcd34d; border-color: rgba(245, 158, 11, 0.35); background: rgba(245, 158, 11, 0.12); }
    pre {
      margin: 0;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .md-view { font-size: 14px; line-height: 1.6; white-space: pre-wrap; }
    .md-view blockquote {
      margin: 8px 0;
      padding: 8px 12px;
      border-left: 3px solid var(--accent);
      background: rgba(148, 163, 184, 0.08);
      border-radius: 0 8px 8px 0;
    }
    .md-view code {
      background: rgba(148, 163, 184, 0.16);
      padding: 1px 5px;
      border-radius: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
    }
    .code-line { display: flex; gap: 10px; }
    .code-ln { color: var(--hint); user-select: none; min-width: 28px; text-align: right; opacity: 0.65; }
    .code-src { flex: 1; white-space: pre-wrap; word-break: break-word; }
    .field { margin-bottom: 14px; }
    .field label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 6px;
    }
    .field input[type="text"],
    .field input[type="number"],
    .field input[type="date"],
    .field textarea,
    .field select {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 14px;
      font-family: inherit;
    }
    .field textarea { min-height: 88px; resize: vertical; }
    .checkbox-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 14px;
    }
    .actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 12px;
    }
    button.btn {
      flex: 1;
      min-width: 120px;
      padding: 11px 14px;
      border: none;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      background: var(--accent);
      color: var(--accent-text);
      transition: opacity 0.15s ease;
    }
    button.btn:disabled { opacity: 0.55; cursor: not-allowed; }
    button.btn.secondary {
      background: transparent;
      color: var(--text);
      border: 1px solid var(--border);
    }
    button.btn.ok { background: var(--ok); color: #052e16; }
    button.btn.danger { background: var(--danger); color: #fff; }
    .diff-line { display: block; padding: 1px 6px; border-radius: 4px; }
    .diff-add { background: rgba(34, 197, 94, 0.16); color: #86efac; }
    .diff-del { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }
    .diff-hunk { color: #7dd3fc; font-weight: 600; }
    .meta-grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 13px; }
    .meta-key { color: var(--hint); font-weight: 600; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .kpi-card {
      background: var(--secondary-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
    }
    .kpi-label { font-size: 12px; color: var(--hint); }
    .kpi-value { font-size: 22px; font-weight: 700; margin-top: 2px; }
    .kpi-delta { font-size: 12px; margin-top: 4px; font-weight: 600; }
    .kpi-delta.ok { color: #86efac; }
    .kpi-delta.warn { color: #fcd34d; }
    .kpi-delta.danger { color: #fca5a5; }
    .kpi-delta.neutral { color: var(--hint); }
    .row-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
      font-size: 13.5px;
    }
    .row-item:last-child { border-bottom: none; }
    .status-toast {
      margin-top: 10px;
      font-size: 13px;
      color: var(--accent);
      min-height: 18px;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="badge">TeleCraft Mini App</div>
      <h1>${safeTitle}</h1>
      ${safeSubtitle}
    </div>
    ${bodyHtml}
    <div id="statusToast" class="status-toast"></div>
  </div>
  <script>
    const APP_ID = ${safeAppId};
    const SUBMIT_TOKEN = ${safeToken};
    const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    if (tg) {
      tg.ready();
      tg.expand();
    }
    function notify(msg) {
      const el = document.getElementById("statusToast");
      if (el) el.textContent = msg;
    }
    async function sendToBot(payload) {
      const json = JSON.stringify(payload);
      let serverDelivered = false;
      // Primary path: POST to TeleCraft MiniAppServer (/api/submit/:appId) so inline web_app buttons work end-to-end
      if (SUBMIT_TOKEN) {
        try {
          const resp = await fetch("/api/submit/" + encodeURIComponent(APP_ID), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: SUBMIT_TOKEN,
              initData: tg && tg.initData ? tg.initData : "",
              payload
            })
          });
          if (resp.ok) {
            serverDelivered = true;
          }
        } catch {
          // fall back to Telegram.WebApp.sendData below
        }
      }

      if (tg) {
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        if (!serverDelivered && typeof tg.sendData === "function") {
          try { tg.sendData(json); } catch {}
        }
        notify("Submitted! Closing...");
        setTimeout(() => tg.close(), 180);
      } else if (serverDelivered) {
        notify("Submitted to TeleCraft agent!");
      } else {
        notify("Preview mode (outside Telegram): " + json);
      }
    }
    ${scriptJs}
  </script>
</body>
</html>`;
}

export function renderMiniAppHtml(
  spec: MiniAppSpec,
  appId: string,
  submitToken?: string
): string {
  const pageMeta = { appId, submitToken };

  if (spec.kind === "artifact") {
    let displayContent = spec.content;
    if (spec.format === "json") {
      try {
        displayContent = JSON.stringify(JSON.parse(spec.content), null, 2);
      } catch {
        displayContent = spec.content;
      }
    }

    const rawEscaped = escapeHtml(displayContent);
    let viewerHtml = `<pre id="artifactContent">${rawEscaped}</pre>`;
    let toggleHtml = "";

    if (spec.format === "markdown") {
      const rendered = markdownToTelegramHtml(spec.content);
      viewerHtml = `<div id="mdRendered" class="md-view">${rendered}</div><pre id="artifactContent" class="hidden">${rawEscaped}</pre>`;
      toggleHtml = `<button class="btn secondary" id="toggleRawBtn" style="flex:0;min-width:auto;padding:6px 10px;font-size:12px;">Raw</button>`;
    } else if (spec.format === "code") {
      const numbered = displayContent
        .split(/\r?\n/)
        .map(
          (line, idx) =>
            `<span class="code-line"><span class="code-ln">${idx + 1}</span><span class="code-src">${escapeHtml(line) || " "}</span></span>`
        )
        .join("");
      viewerHtml = `<pre id="artifactContent" class="hidden">${rawEscaped}</pre><pre>${numbered}</pre>`;
    }

    const fmtLabel = escapeHtml(spec.language ? `${spec.format} · ${spec.language}` : spec.format);
    const bodyHtml = `
      <div class="card">
        <div class="toolbar">
          <span class="pill">${fmtLabel}</span>
          ${toggleHtml}
        </div>
        ${viewerHtml}
      </div>
      <div class="actions">
        <button class="btn secondary" id="copyBtn">📋 Copy Content</button>
        <button class="btn" id="ackBtn">✅ Done</button>
      </div>
    `;
    const scriptJs = `
      const toggleBtn = document.getElementById("toggleRawBtn");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", () => {
          const md = document.getElementById("mdRendered");
          const raw = document.getElementById("artifactContent");
          const showingRaw = !raw.classList.contains("hidden");
          raw.classList.toggle("hidden", showingRaw);
          md.classList.toggle("hidden", !showingRaw);
          toggleBtn.textContent = showingRaw ? "Raw" : "Preview";
        });
      }
      document.getElementById("copyBtn").addEventListener("click", async () => {
        const text = document.getElementById("artifactContent").textContent || "";
        try {
          await navigator.clipboard.writeText(text);
          notify("Copied to clipboard!");
        } catch {
          notify("Copy not permitted in this browser.");
        }
      });
      document.getElementById("ackBtn").addEventListener("click", () => {
        void sendToBot({ kind: "artifact_ack", appId: APP_ID });
      });
    `;
    return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs, pageMeta);
  }

  if (spec.kind === "form") {
    const fieldsHtml = spec.fields
      .map((f) => {
        const id = `field_${escapeHtml(f.name)}`;
        const name = escapeHtml(f.name);
        const label = escapeHtml(f.label);
        const req = f.required ? "required" : "";
        const ph = f.placeholder ? `placeholder="${escapeHtml(f.placeholder)}"` : "";

        if (f.type === "textarea") {
          const val = f.defaultValue !== undefined ? escapeHtml(String(f.defaultValue)) : "";
          return `<div class="field"><label for="${id}">${label}</label><textarea id="${id}" name="${name}" ${req} ${ph}>${val}</textarea></div>`;
        }
        if (f.type === "select") {
          const opts = (f.options ?? [])
            .map((o) => {
              const selected = f.defaultValue === o.value ? "selected" : "";
              return `<option value="${escapeHtml(o.value)}" ${selected}>${escapeHtml(o.label)}</option>`;
            })
            .join("");
          return `<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${name}" ${req}>${opts}</select></div>`;
        }
        if (f.type === "checkbox") {
          const checked = f.defaultValue ? "checked" : "";
          return `<div class="field"><label class="checkbox-row"><input type="checkbox" id="${id}" name="${name}" ${checked} /><span>${label}</span></label></div>`;
        }
        const inputType = f.type === "number" ? "number" : f.type === "date" ? "date" : "text";
        const val = f.defaultValue !== undefined ? `value="${escapeHtml(String(f.defaultValue))}"` : "";
        return `<div class="field"><label for="${id}">${label}</label><input type="${inputType}" id="${id}" name="${name}" ${val} ${req} ${ph} /></div>`;
      })
      .join("\n");

    const submitLabelText = spec.submitLabel ?? "Submit";
    const submitLabel = escapeHtml(submitLabelText);
    const safeFieldsMeta = safeJsonForScript(spec.fields.map((f) => ({ name: f.name, type: f.type })));
    const safeSubmitLabel = safeJsonForScript(submitLabelText);

    const bodyHtml = `
      <form id="telecraftForm" class="card">
        ${fieldsHtml}
        <div class="actions">
          <button type="submit" class="btn" id="submitBtn">${submitLabel}</button>
        </div>
      </form>
    `;
    const scriptJs = `
      const formEl = document.getElementById("telecraftForm");
      const fields = ${safeFieldsMeta};
      function collectAndSubmit() {
        if (!formEl.reportValidity()) return;
        const values = {};
        for (const f of fields) {
          const el = formEl.elements[f.name];
          if (!el) continue;
          if (f.type === "checkbox") values[f.name] = Boolean(el.checked);
          else if (f.type === "number") values[f.name] = el.value === "" ? null : Number(el.value);
          else values[f.name] = el.value;
        }
        void sendToBot({ kind: "form_submit", appId: APP_ID, values });
      }
      formEl.addEventListener("submit", (e) => {
        e.preventDefault();
        collectAndSubmit();
      });
      if (tg && tg.MainButton) {
        tg.MainButton.setText(${safeSubmitLabel});
        tg.MainButton.show();
        tg.MainButton.onClick(collectAndSubmit);
      }
    `;
    return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs, pageMeta);
  }

  if (spec.kind === "dashboard") {
    const kpiHtml = spec.metrics
      .map((m) => {
        const tone = m.tone ?? "neutral";
        const delta = m.delta ? `<div class="kpi-delta ${escapeHtml(tone)}">${escapeHtml(m.delta)}</div>` : "";
        return `<div class="kpi-card"><div class="kpi-label">${escapeHtml(m.label)}</div><div class="kpi-value">${escapeHtml(m.value)}</div>${delta}</div>`;
      })
      .join("");

    const rowsHtml =
      spec.rows && spec.rows.length > 0
        ? `<div class="card">${spec.rows
            .map(
              (r) =>
                `<div class="row-item"><div><strong>${escapeHtml(r.label)}</strong>${r.status ? ` <span class="pill">${escapeHtml(r.status)}</span>` : ""}</div><div>${escapeHtml(r.value)}</div></div>`
            )
            .join("")}</div>`
        : "";

    const actions = spec.actions && spec.actions.length > 0
      ? spec.actions
      : [{ id: "close", label: "✅ Done", style: "primary" as const }];
    const actionsHtml = actions
      .map((a) => {
        const cls = a.style && a.style !== "primary" ? `btn ${escapeHtml(a.style)}` : "btn";
        return `<button class="${cls}" data-action-id="${escapeHtml(a.id)}">${escapeHtml(a.label)}</button>`;
      })
      .join("");

    const bodyHtml = `
      <div class="kpi-grid">${kpiHtml}</div>
      ${rowsHtml}
      <div class="actions">${actionsHtml}</div>
    `;
    const scriptJs = `
      document.querySelectorAll("[data-action-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          void sendToBot({
            kind: "dashboard_action",
            appId: APP_ID,
            actionId: btn.getAttribute("data-action-id")
          });
        });
      });
    `;
    return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs, pageMeta);
  }

  // approval_diff
  const metaEntries = Object.entries(spec.metadata ?? {});
  const metaHtml =
    metaEntries.length > 0
      ? `<div class="card"><div class="meta-grid">${metaEntries
          .map(([k, v]) => `<div class="meta-key">${escapeHtml(k)}</div><div>${escapeHtml(v)}</div>`)
          .join("")}</div></div>`
      : "";

  let addedCount = 0;
  let removedCount = 0;
  const diffLinesHtml = spec.diff
    .split(/\r?\n/)
    .map((line) => {
      const esc = escapeHtml(line) || " ";
      if (line.startsWith("+") && !line.startsWith("+++")) {
        addedCount++;
        return `<span class="diff-line diff-add">${esc}</span>`;
      }
      if (line.startsWith("-") && !line.startsWith("---")) {
        removedCount++;
        return `<span class="diff-line diff-del">${esc}</span>`;
      }
      if (line.startsWith("@@")) {
        return `<span class="diff-line diff-hunk">${esc}</span>`;
      }
      return `<span class="diff-line">${esc}</span>`;
    })
    .join("");

  const bodyHtml = `
    ${spec.summary ? `<div class="card">${escapeHtml(spec.summary)}</div>` : ""}
    ${metaHtml}
    <div class="card">
      <div class="toolbar">
        <span>${spec.filePath ? `📄 ${escapeHtml(spec.filePath)}` : "Unified Diff"}</span>
        <span>
          <span class="pill ok">+${addedCount}</span>
          <span class="pill danger">-${removedCount}</span>
        </span>
      </div>
      <pre>${diffLinesHtml}</pre>
    </div>
    <div class="card field" style="margin-bottom:0;">
      <label for="reviewComment">Optional review note</label>
      <input type="text" id="reviewComment" placeholder="Add a short comment (optional)..." />
    </div>
    <div class="actions">
      <button class="btn ok" id="approveBtn">✅ Approve</button>
      <button class="btn danger" id="rejectBtn">❌ Reject</button>
    </div>
  `;
  const scriptJs = `
    function getComment() {
      const el = document.getElementById("reviewComment");
      return el ? el.value.trim() : "";
    }
    document.getElementById("approveBtn").addEventListener("click", () => {
      const comment = getComment();
      void sendToBot({
        kind: "approval_diff",
        appId: APP_ID,
        decision: "approve",
        ...(comment ? { comment } : {})
      });
    });
    document.getElementById("rejectBtn").addEventListener("click", () => {
      const comment = getComment();
      void sendToBot({
        kind: "approval_diff",
        appId: APP_ID,
        decision: "reject",
        ...(comment ? { comment } : {})
      });
    });
  `;
  return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs, pageMeta);
}
