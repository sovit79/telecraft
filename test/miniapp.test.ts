import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { TeleCraft, verifyTelegramInitData } from "../src/index.js";

function buildSignedInitData(botToken: string, user: { id: number; username?: string }, authDate = Math.floor(Date.now() / 1000)): string {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate));
  params.set("query_id", "AAHdF6IQAAAAAN0XohDhrOrc");
  params.set("user", JSON.stringify(user));

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

describe("MiniAppServer", () => {
  const instances: TeleCraft[] = [];

  afterEach(async () => {
    for (const tg of instances) {
      await tg.stop();
    }
    instances.length = 0;
  });

  it("serves artifact, form, approval_diff, and dashboard templates with security headers and XSS-safe JSON", async () => {
    const tg = new TeleCraft({
      token: "12345:TEST_TOKEN",
      polling: false,
      miniAppPort: 0,
      logLevel: "silent"
    });
    instances.push(tg);

    const started = await tg.miniApp.start();
    expect(started.port).toBeGreaterThan(0);

    const artifact = tg.miniApp.createApp({
      kind: "artifact",
      title: "Latency Report",
      format: "markdown",
      content: "# Report\n**P95 = 12ms**"
    });
    const form = tg.miniApp.createApp({
      kind: "form",
      title: "Alert Rule",
      submitLabel: "</script><script>alert(1)</script>",
      fields: [{ name: "threshold", label: "Threshold", type: "number", defaultValue: 5 }]
    });
    const diff = tg.miniApp.createApp({
      kind: "approval_diff",
      title: "Patch Review",
      filePath: "src/app.ts",
      diff: "@@ -1 +1 @@\n-old\n+new"
    });
    const dashboard = tg.miniApp.createApp({
      kind: "dashboard",
      title: "Cluster Health",
      metrics: [
        { label: "Uptime", value: "99.98%", delta: "+0.02%", tone: "ok" },
        { label: "Errors", value: "0.01%", tone: "neutral" }
      ],
      rows: [{ label: "worker-eu", value: "healthy", status: "OK" }],
      actions: [{ id: "scale_up", label: "Scale +1", style: "ok" }]
    });

    const resArtifact = await fetch(artifact.localUrl);
    expect(resArtifact.status).toBe(200);
    expect(resArtifact.headers.get("x-content-type-options")).toBe("nosniff");
    expect(resArtifact.headers.get("content-security-policy")).toContain("telegram.org");
    const htmlArtifact = await resArtifact.text();
    expect(htmlArtifact).toContain("telegram-web-app.js");
    expect(htmlArtifact).toContain("Latency Report");
    expect(htmlArtifact).toContain("<b>P95 = 12ms</b>");

    const resForm = await fetch(form.localUrl);
    expect(resForm.status).toBe(200);
    const htmlForm = await resForm.text();
    expect(htmlForm).toContain("telecraftForm");
    // Ensure </script> injection inside inline JS is safely unicode-escaped
    expect(htmlForm).not.toContain('"</script><script>alert(1)</script>"');
    expect(htmlForm).toContain("\\u003c/script\\u003e");

    const resDiff = await fetch(diff.localUrl);
    expect(resDiff.status).toBe(200);
    const htmlDiff = await resDiff.text();
    expect(htmlDiff).toContain("diff-add");
    expect(htmlDiff).toContain("+1");
    expect(htmlDiff).toContain("-1");

    const resDash = await fetch(dashboard.localUrl);
    expect(resDash.status).toBe(200);
    const htmlDash = await resDash.text();
    expect(htmlDash).toContain("Cluster Health");
    expect(htmlDash).toContain("99.98%");

    const res404 = await fetch(`http://127.0.0.1:${started.port}/app/does_not_exist`);
    expect(res404.status).toBe(404);
  });

  it("verifies Telegram initData HMAC-SHA256 and bridges /api/submit/:appId into launch({ wait: true })", async () => {
    const token = "98765:SECRET_BOT_TOKEN";
    const validInit = buildSignedInitData(token, { id: 42, username: "alice" });
    expect(verifyTelegramInitData(validInit, token)).toMatchObject({
      valid: true,
      user: { id: 42, username: "alice" }
    });
    expect(verifyTelegramInitData(validInit, "wrong:token").valid).toBe(false);
    expect(verifyTelegramInitData(buildSignedInitData(token, { id: 42 }, 1000), token, 60).valid).toBe(false);

    const tg = new TeleCraft({
      token,
      defaultChatId: 777,
      polling: false,
      miniAppPort: 0,
      miniAppPublicUrl: "https://demo.example.com",
      logLevel: "silent"
    });
    instances.push(tg);

    let capturedAppId = "";
    tg.client.api.config.use(async (_prev, method, payload) => {
      if (method === "sendMessage") {
        const markup = (payload as Record<string, unknown>).reply_markup as {
          inline_keyboard?: Array<Array<{ web_app?: { url: string } }>>;
        };
        const url = markup?.inline_keyboard?.[0]?.[0]?.web_app?.url ?? "";
        capturedAppId = url.split("/app/")[1] ?? "";
        return {
          ok: true,
          result: {
            message_id: 501,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 777, type: "private" },
            text: ""
          }
        } as never;
      }
      return { ok: true, result: true } as never;
    });

    const launchPromise = tg.miniApp.launch({
      spec: {
        kind: "form",
        title: "Config Form",
        fields: [{ name: "env", label: "Env", type: "text" }]
      },
      wait: true,
      timeoutMs: 5000
    });

    // Wait briefly for server & sendMessage
    await new Promise((r) => setTimeout(r, 60));
    expect(capturedAppId).toBeTruthy();

    // Fetch page to read embedded SUBMIT_TOKEN (same as browser client)
    const started = await tg.miniApp.start();
    const pageHtml = await (await fetch(`http://127.0.0.1:${started.port}/app/${capturedAppId}`)).text();
    const tokenMatch = pageHtml.match(/const SUBMIT_TOKEN = "([^"]+)";/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const submitUrl = `http://127.0.0.1:${started.port}/api/submit/${capturedAppId}`;

    // Wrong token -> 403
    const badTokenRes = await fetch(submitUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "bad", payload: {} })
    });
    expect(badTokenRes.status).toBe(403);

    // Invalid initData -> 401
    const badInitRes = await fetch(submitUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tokenMatch![1], initData: "hash=" + "0".repeat(64), payload: {} })
    });
    expect(badInitRes.status).toBe(401);

    // Valid token + signed initData -> 200 and resolves launchPromise!
    const okRes = await fetch(submitUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: tokenMatch![1],
        initData: validInit,
        payload: { kind: "form_submit", appId: capturedAppId, values: { env: "production" } }
      })
    });
    expect(okRes.status).toBe(200);

    const launched = await launchPromise;
    expect(launched.timedOut).toBe(false);
    expect(launched.submittedBy?.username).toBe("alice");
    expect(launched.submission).toMatchObject({
      kind: "form_submit",
      values: { env: "production" }
    });
  });
});
