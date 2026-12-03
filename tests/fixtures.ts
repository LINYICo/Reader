import { setTimeout as delay } from "node:timers/promises";
import { articleData } from "../tools/fixtures.ts";
import { JSDOM } from "jsdom";
import { createCompletion } from "../src/page.ts";
export const href = "https://cn.wsj.com/articles/current";
export const text = [
  "First native paragraph.",
  "Second delivered paragraph.",
  "Third delivered paragraph.",
];
export function source(body = text.join("\n\n"), url = href) {
  return articleData(url, "Article title", body.split(/\r?\n+/u));
}
export function appendPublisherData(parent: Element, data: unknown) {
  const script = parent.ownerDocument.createElement("script");
  script.id = "__NEXT_DATA__";
  script.type = "application/json";
  script.textContent = JSON.stringify(data);
  parent.append(script);
  return script;
}
export function page() {
  const dom = new JSDOM(
    '<h1>Article title</h1><article><section><p>First native <a href="#note">paragraph.</a></p><figure><img alt="Original"><figcaption><p>Picture caption</p></figcaption></figure><video controls></video><button>Original control</button></section></article>',
    { url: href },
  );
  const document = dom.window.document;
  const script = appendPublisherData(document.head, source());
  const completion = createCompletion(document);
  const reconcile = (address = href, signal = new AbortController().signal) =>
    completion.reconcile(address, signal);
  return {
    dom,
    document,
    script,
    completion,
    reconcile,
    window: dom.window as unknown as Window,
  };
}

export async function waitFor(
  check: () => void,
  { interval = 10, timeout = 1000 } = {},
): Promise<void> {
  const deadline = performance.now() + timeout;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (performance.now() >= deadline) throw error;
    }
    await delay(interval);
  }
}
