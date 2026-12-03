import { articleData } from "./fixtures.ts";
import { CryptoHasher, serve as serveHttp } from "bun";
import * as path from "node:path";
import { bundleBrowserScripts, verifyExtension } from "./build.ts";

export async function serve() {
  const { buildId, outputs } = await verifyExtension();
  const client = await bundleBrowserScripts(
    {
      suite: "tools/browser-suite.ts",
      performance: "tools/performance.ts",
      lifecycle: "tools/lifecycle.ts",
    },
    ".build/browser",
  );
  const scripts = new Map(
    client.map((file) => [path.basename(file.path), file.contents]),
  );
  const getAsset = (name: string) => {
    const file = outputs.find((output) => path.basename(output.path) === name);
    if (!file) throw new Error(`Missing generated artifact: ${name}`);
    return file.contents;
  };
  const content = getAsset("content.js");
  const map = getAsset("content.js.map");
  const wsjStyle = getAsset("wsj.css");
  const suite = scripts.get("suite.js");
  const performanceScript = scripts.get("performance.js");
  const lifecycleScript = scripts.get("lifecycle.js");
  if (!suite || !performanceScript || !lifecycleScript)
    throw new Error("Missing or invalid browser fixture output");
  const suiteId = new CryptoHasher("sha256").update(suite).digest("hex");
  const lifecycleId = new CryptoHasher("sha256")
    .update(lifecycleScript)
    .digest("hex");
  const fixture =
    '<!doctype html><html><meta charset=utf-8><title>Synthetic article</title><h1>Fixture title</h1><article><section><p id=anchor>Opening paragraph.</p><figure><img id=media alt="Original image" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'20\' height=\'20\'/%3E"><figcaption>Original caption</figcaption></figure><button id=control>Original control</button><video controls></video><a href="#note">Footnote</a><sup id=note>1</sup></section></article><script id=__NEXT_DATA__ type="application/json">' +
    JSON.stringify(
      articleData("/articles/fixture", "Fixture title", [
        "Opening paragraph.",
        "Second paragraph.",
        "Final paragraph.",
      ]),
    ) +
    "</script></html>";
  const index = `<!doctype html><html><meta charset=utf-8><title>Reader browser checks</title><body data-build="${buildId}" data-suite="${suiteId}"><h1>Reader browser checks</h1><p>Safari engine fixtures. Installed-extension acceptance is checked separately.</p><p id=status>Running</p><ol id=results></ol><div id=frames></div><script src=/suite.js></script></body></html>`;
  const performancePage = `<!doctype html><html><meta charset=utf-8><title>Reader module performance</title><body data-build="${buildId}"><h1>Module benchmark</h1><p>Synthetic DOM work only; not article load time or overall CPU usage.</p><p id=status>Running</p><script src=/performance.js></script></body></html>`;
  const lifecyclePage = `<!doctype html><html><meta charset=utf-8><title>Reader page-cache check</title><body data-build="${buildId}" data-suite="${lifecycleId}"><h1>Fixture title</h1><article><section><p id=anchor>Opening paragraph.</p><button id=control>Native control</button><input id=focus aria-label="Focus check"></section></article><script id=__NEXT_DATA__ type="application/json">${JSON.stringify(articleData("/articles/lifecycle", "Fixture title", ["Opening paragraph.", "Second paragraph.", "Final paragraph."]))}</script><script src=/content.js></script><script src=/lifecycle.js></script></body></html>`;
  const resources = new Map<
    string,
    { body: string | Uint8Array<ArrayBuffer>; type: string }
  >([
    ["/", { body: index, type: "text/html" }],
    ["/articles/fixture", { body: fixture, type: "text/html" }],
    ["/articles/lifecycle", { body: lifecyclePage, type: "text/html" }],
    ["/lifecycle.js", { body: lifecycleScript, type: "text/javascript" }],
    [
      "/lifecycle-away",
      {
        body: "<!doctype html><title>Page-cache navigation target</title><h1>Navigation target</h1>",
        type: "text/html",
      },
    ],
    ["/content.js", { body: content, type: "text/javascript" }],
    ["/content.js.map", { body: map, type: "application/json" }],
    ["/wsj.css", { body: wsjStyle, type: "text/css" }],
    [
      "/wsj-consent-fixture.css",
      {
        body: "html.sp-message-open { height: 100vh !important; width: 100vw !important; } html.sp-message-open body { position: fixed !important; overflow: hidden !important; top: 0 !important; }",
        type: "text/css",
      },
    ],
    ["/suite.js", { body: suite, type: "text/javascript" }],
    ["/performance", { body: performancePage, type: "text/html" }],
    ["/performance.js", { body: performanceScript, type: "text/javascript" }],
  ]);
  const server = serveHttp({
    hostname: "127.0.0.1",
    port: 0,
    development: false,
    fetch(request) {
      const headers = new Headers({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; connect-src 'none'; img-src data:; media-src 'none'; object-src 'none'; base-uri 'none'",
      });
      const resource =
        request.method === "GET"
          ? resources.get(new URL(request.url).pathname)
          : undefined;
      if (!resource) return new Response(null, { status: 404, headers });
      headers.set("Content-Type", resource.type);
      return new Response(resource.body, { headers });
    },
  });
  return { server, url: server.url.href, buildId, suiteId };
}
if (import.meta.main) {
  const { server, url, buildId } = await serve();
  console.log(
    `Browser checks URL: ${url}\nBuild: ${buildId}\nRead: return globalThis.readerChecks;`,
  );
  const stop = () => {
    void server.stop(true);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
