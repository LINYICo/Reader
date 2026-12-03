import assert from "node:assert/strict";
import { onTestFinished, test } from "bun:test";
import * as fs from "node:fs/promises";
import { serve } from "../../tools/browser.ts";

test("Safari browser harness exposes only frozen local fixtures and exact runtime bytes", async () => {
  const { server, url, buildId } = await serve();
  onTestFinished(() => server.stop(true));
  assert.equal(new URL(url).hostname, "127.0.0.1");
  const response = await fetch(new URL("/content.js", url));
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    await fs.readFile("extension/content.js"),
  );
  assert.equal(response.headers.get("cache-control"), "no-store");
  const sheet = await fetch(new URL("/wsj.css", url));
  assert.equal(sheet.headers.get("content-type"), "text/css");
  assert.equal(
    await sheet.text(),
    await fs.readFile("extension/wsj.css", "utf8"),
  );
  assert.equal((await fetch(new URL("/bloomberg.css", url))).status, 404);
  assert.equal(
    (await fetch(new URL("/wsj-consent-fixture.css", url))).status,
    200,
  );
  assert.match(
    response.headers.get("content-security-policy") ?? "",
    /connect-src 'none'/u,
  );
  assert.equal((await fetch(new URL("/package.json", url))).status, 404);
  const benchmark = await fetch(new URL("/performance", url));
  assert.equal(benchmark.status, 200);
  assert.ok((await benchmark.text()).includes(`data-build="${buildId}"`));
  assert.equal((await fetch(new URL("/performance.js", url))).status, 200);
  const lifecycle = await fetch(new URL("/articles/lifecycle", url));
  const lifecycleHtml = await lifecycle.text();
  assert.ok(lifecycleHtml.includes(`data-build="${buildId}"`));
  assert.ok(
    lifecycleHtml.includes("/content.js") &&
      lifecycleHtml.includes("/lifecycle.js"),
  );
  assert.equal((await fetch(new URL("/lifecycle.js", url))).status, 200);
  assert.equal((await fetch(new URL("/lifecycle-away", url))).status, 200);
  assert.equal((await fetch(url, { method: "POST" })).status, 404);
});
