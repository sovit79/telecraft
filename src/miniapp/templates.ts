import { escapeHtml } from "../format/markdown.js";
import type { MiniAppSpec } from "../types.js";

function renderBasePage(title: string, subtitle: string | undefined, bodyHtml: string, scriptJs: string): string {
  const safeTitle = escapeHtml(title);
  const safeSubtitle = subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : "";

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
      --danger: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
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
    pre {
      margin: 0;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }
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
    }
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
    .status-toast {
      margin-top: 10px;
      font-size: 13px;
      color: var(--accent);
      min-height: 18px;
    }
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
    const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    if (tg) {
      tg.ready();
      tg.expand();
    }
    function notify(msg) {
      const el = document.getElementById("statusToast");
      if (el) el.textContent = msg;
    }
    function sendToBot(payload) {
      const json = JSON.stringify(payload);
      if (tg) {
        if (tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
        tg.sendData(json);
        tg.close();
      } else {
        notify("Preview mode (outside Telegram): " + json);
      }
    }
    ${scriptJs}
  </script>
</body>
</html>`;
}

export function renderMiniAppHtml(spec: MiniAppSpec, appId: string): string {
  if (spec.kind === "artifact") {
    const rawContent = escapeHtml(spec.content);
    const bodyHtml = `
      <div class="card">
        <pre id="artifactContent">${rawContent}</pre>
      </div>
      <div class="actions">
        <button class="btn secondary" id="copyBtn">📋 Copy Content</button>
        <button class="btn" id="ackBtn">✅ Done</button>
      </div>
    `;
    const scriptJs = `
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
        sendToBot({ kind: "artifact_ack", appId: ${JSON.stringify(appId)} });
      });
    `;
    return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs);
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

    const submitLabel = escapeHtml(spec.submitLabel ?? "Submit");
    const bodyHtml = `
      <form id="telecraftForm" class="card">
        ${fieldsHtml}
        <div class="actions">
          <button type="submit" class="btn">${submitLabel}</button>
        </div>
      </form>
    `;
    const scriptJs = `
      const formEl = document.getElementById("telecraftForm");
      formEl.addEventListener("submit", (e) => {
        e.preventDefault();
        const values = {};
        const fields = ${JSON.stringify(spec.fields.map((f) => ({ name: f.name, type: f.type })))};
        for (const f of fields) {
          const el = formEl.elements[f.name];
          if (!el) continue;
          if (f.type === "checkbox") values[f.name] = Boolean(el.checked);
          else if (f.type === "number") values[f.name] = el.value === "" ? null : Number(el.value);
          else values[f.name] = el.value;
        }
        sendToBot({ kind: "form_submit", appId: ${JSON.stringify(appId)}, values });
      });
    `;
    return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs);
  }

  // approval_diff
  const metaEntries = Object.entries(spec.metadata ?? {});
  const metaHtml =
    metaEntries.length > 0
      ? `<div class="card"><div class="meta-grid">${metaEntries
          .map(([k, v]) => `<div class="meta-key">${escapeHtml(k)}</div><div>${escapeHtml(v)}</div>`)
          .join("")}</div></div>`
      : "";

  const diffLinesHtml = spec.diff
    .split(/\r?\n/)
    .map((line) => {
      const esc = escapeHtml(line) || " ";
      if (line.startsWith("+") && !line.startsWith("+++")) {
        return `<span class="diff-line diff-add">${esc}</span>`;
      }
      if (line.startsWith("-") && !line.startsWith("---")) {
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
      ${spec.filePath ? `<div style="font-size:12px;color:var(--hint);margin-bottom:8px;">📄 ${escapeHtml(spec.filePath)}</div>` : ""}
      <pre>${diffLinesHtml}</pre>
    </div>
    <div class="actions">
      <button class="btn ok" id="approveBtn">✅ Approve</button>
      <button class="btn danger" id="rejectBtn">❌ Reject</button>
    </div>
  `;
  const scriptJs = `
    document.getElementById("approveBtn").addEventListener("click", () => {
      sendToBot({ kind: "approval_diff", appId: ${JSON.stringify(appId)}, decision: "approve" });
    });
    document.getElementById("rejectBtn").addEventListener("click", () => {
      sendToBot({ kind: "approval_diff", appId: ${JSON.stringify(appId)}, decision: "reject" });
    });
  `;
  return renderBasePage(spec.title, spec.subtitle, bodyHtml, scriptJs);
}
