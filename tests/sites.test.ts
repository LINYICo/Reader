import assert from "node:assert/strict";
import { onTestFinished, test } from "bun:test";
import { JSDOM } from "jsdom";
import { articleData } from "../tools/fixtures.ts";
import { readPageDelivery } from "../src/delivery.ts";
import { createSession } from "../src/session.ts";
import { sitePolicy } from "../src/sites.ts";
import { appendPublisherData, waitFor } from "./fixtures.ts";

function fixture(href: string, data: unknown) {
  const dom = new JSDOM(
    '<h1>Title</h1><article><section><p>Opening paragraph.</p><button>Native control</button><img alt="Native image"></section></article>',
    { url: href },
  );
  const document = dom.window.document;
  appendPublisherData(document.head, data);
  return { dom, document };
}

test("only WSJ Chinese is a supported production website", () => {
  for (const href of [
    "https://cn.wsj.com/articles/example",
    "https://cn.wsj.com/",
    "http://127.0.0.1/articles/fixture",
  ]) {
    const url = new URL(href);
    const policy = sitePolicy(url);
    assert.ok(policy, href);
    assert.equal(
      policy.observeOutsideArticle,
      url.hostname === "cn.wsj.com",
      href,
    );
  }
  for (const href of [
    "https://www.bloomberg.com/news/articles/example",
    "https://www.bloomberg.com/",
    "https://www.wsj.com/articles/example",
    "https://cn.wsj.com.example.test/articles/example",
    "https://unsupported.example/articles/example",
    "javascript:/articles/example",
  ])
    assert.equal(sitePolicy(new URL(href)), undefined, href);
});

test("WSJ delivery accepts verified text and excludes unrelated Story data", () => {
  const url = "https://cn.wsj.com/articles/fixture";
  const body = articleData(url, "Fixture title", [
    "Opening paragraph.",
    "Verified WSJ continuation.",
  ]);
  const result = readPageDelivery(body, url);
  assert.equal(result.reason, "page-data-body-available");
  assert.deepEqual(result.texts[0]?.paragraphs, [
    "Opening paragraph.",
    "Verified WSJ continuation.",
  ]);
  const data = body.props.pageProps as Record<string, unknown>;
  data.story = { __modelType: "Story" };
  assert.equal(
    readPageDelivery(body, url).reason,
    "page-data-identity-unverified",
  );
  delete data.articleData;
  assert.equal(readPageDelivery(body, url).reason, "page-data-no-article");
});

test("WSJ homepage recovers stale consent scroll without auditing articles", async () => {
  const { dom, document } = fixture("https://cn.wsj.com/", {});
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  const root = document.documentElement;
  const container = document.createElement("div");
  container.id = "sp_message_container_1";
  container.hidden = true;
  document.body.append(container);
  root.classList.add("sp-message-open");
  let checks = 0;
  const session = createSession(
    dom.window as unknown as Window,
    "test",
    undefined,
    () => {
      checks++;
      return true;
    },
  );
  onTestFinished(() => session.dispose());
  session.start();
  const recovered = () => root.hasAttribute("data-reader-wsj-scroll");
  assert.equal(root.dataset.readerStatus, "ignored");
  assert.equal(recovered(), false);
  const frame = document.createElement("iframe");
  frame.id = "sp_message_iframe_1";
  container.append(frame);
  await waitFor(() => assert.equal(recovered(), true));
  assert.ok(checks > 1);
  container.hidden = false;
  await waitFor(() => assert.equal(recovered(), false));
  container.hidden = true;
  await waitFor(() => assert.equal(recovered(), true));
  session.dispose();
  assert.equal(recovered(), false);
  assert.ok(container.isConnected && frame.isConnected);
  assert.ok(root.classList.contains("sp-message-open"));
  assert.equal(root.dataset.readerStatus, "ignored");
});
