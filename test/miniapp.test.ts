import { afterEach, describe, expect, it } from "vitest";
import { TeleCraft } from "../src/index.js";

describe("MiniAppServer", () => {
  const instances: TeleCraft[] = [];

  afterEach(async () => {
    for (const tg of instances) {
      await tg.stop();
    }
    instances.length = 0;
  });

  it("serves artifact, form, and approval_diff templates over HTTP and returns 404 for missing IDs", async () => {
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
      content: "# Report\nP95 = 12ms"
    });
    const form = tg.miniApp.createApp({
      kind: "form",
      title: "Alert Rule",
      fields: [{ name: "threshold", label: "Threshold", type: "number", defaultValue: 5 }]
    });
    const diff = tg.miniApp.createApp({
      kind: "approval_diff",
      title: "Patch Review",
      filePath: "src/app.ts",
      diff: "@@ -1 +1 @@\n-old\n+new"
    });

    const resArtifact = await fetch(artifact.localUrl);
    expect(resArtifact.status).toBe(200);
    const htmlArtifact = await resArtifact.text();
    expect(htmlArtifact).toContain("telegram-web-app.js");
    expect(htmlArtifact).toContain("Latency Report");

    const resForm = await fetch(form.localUrl);
    expect(resForm.status).toBe(200);
    expect(await resForm.text()).toContain("telecraftForm");

    const resDiff = await fetch(diff.localUrl);
    expect(resDiff.status).toBe(200);
    expect(await resDiff.text()).toContain("diff-add");

    const res404 = await fetch(`http://127.0.0.1:${started.port}/app/does_not_exist`);
    expect(res404.status).toBe(404);
  });
});
