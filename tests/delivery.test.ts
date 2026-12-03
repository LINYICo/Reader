import assert from "node:assert/strict";
import { onTestFinished, test } from "bun:test";
import { JSDOM } from "jsdom";
import { createCompletion } from "../src/page.ts";
import { createSession } from "../src/session.ts";
import { appendPublisherData, waitFor } from "./fixtures.ts";

const href = "https://cn.wsj.com/articles/current";
function payload(snippet = false, url = href) {
  return {
    props: {
      pageProps: {
        isSnippetView: snippet,
        isPreviewArticle: false,
        articleData: {
          __typename: "Article",
          canonicalUrl: url,
          headline: { text: "Title" },
          flattenedBody: [
            { __typename: "ImageArticleBody", type: "image" },
            {
              __typename: "ParagraphArticleBody",
              type: "paragraph",
              content: [{ text: "Native opening " }, { text: "paragraph." }],
            },
            {
              __typename: "ParagraphArticleBody",
              type: "paragraph",
              content: [{ text: "Complete delivered ending." }],
            },
          ],
        },
      },
    },
  };
}
function fixture(data: unknown = payload()) {
  const dom = new JSDOM(
    '<h1>Title</h1><article><section><p>Native opening <a href="#note">paragraph.</a></p><figure><img alt="Native image"></figure><button>Native control</button></section><div><p>Subscription control</p></div></article>',
    { url: href },
  );
  const document = dom.window.document;
  const script = appendPublisherData(document.head, data);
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

test("complete identity-matched page data fills missing body paragraphs while retaining page controls", () => {
  const { dom, document, reconcile, completion } = fixture();
  onTestFinished(() => dom.window.close());
  const original = [...document.querySelectorAll("article *")];
  const before = document.body.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  const additions = [
    ...document.querySelectorAll('[data-reader="completion"]'),
  ];
  assert.equal(additions.length, 1);
  assert.equal(additions[0]?.textContent, "Complete delivered ending.");
  assert.ok(original.every((node) => node.isConnected));
  assert.equal(reconcile().status, "enhanced");
  completion.reset();
  assert.equal(document.body.innerHTML, before);
});

test("snippet page data is explicitly diagnosed and never treated as complete text", () => {
  const { dom, reconcile } = fixture(payload(true));
  onTestFinished(() => dom.window.close());
  assert.deepEqual(reconcile(), {
    status: "preserved",
    reason: "page-data-preview-only",
  });
});

test("page data requires an explicit complete state and matching canonical article and headline", () => {
  for (const kind of ["unknown", "preview", "identity", "headline", "type"]) {
    const data = payload();
    if (kind === "unknown")
      Object.assign(data.props.pageProps, { isSnippetView: undefined });
    if (kind === "preview") data.props.pageProps.isPreviewArticle = true;
    if (kind === "identity")
      data.props.pageProps.articleData.canonicalUrl = href + "-other";
    if (kind === "headline")
      data.props.pageProps.articleData.headline.text = "Another title";
    if (kind === "type")
      data.props.pageProps.articleData.__typename = "Recommendation";
    const { dom, reconcile } = fixture(data);
    onTestFinished(() => dom.window.close());
    assert.equal(reconcile().status, "preserved", kind);
  }
});

test("unknown or malformed body blocks cannot silently omit article text", () => {
  for (const block of [
    { type: "unknown", content: [{ text: "Missing text" }] },
    {
      type: "paragraph",
      __typename: "ParagraphArticleBody",
      content: [{ nested: "Missing text" }],
    },
    {
      type: "paragraph",
      __typename: "ParagraphArticleBody",
      content: [{ text: 42 }],
    },
  ]) {
    const data = payload();
    const body: unknown[] = data.props.pageProps.articleData.flattenedBody;
    body.push(block);
    const { dom, reconcile } = fixture(data);
    onTestFinished(() => dom.window.close());
    assert.equal(reconcile().status, "preserved");
  }
});

test("conflicting publisher page-data scripts preserve the original page", () => {
  const { dom, document, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const conflict = payload();
  conflict.props.pageProps.articleData.flattenedBody.at(-1)!.content = [
    { text: "A contradictory ending." },
  ];
  appendPublisherData(document.head, conflict);
  assert.deepEqual(reconcile(), {
    status: "preserved",
    reason: "conflicting-body-data",
  });
});

test("next-data hydration reconciles preview, complete text, and replacement without duplicate additions", async () => {
  const { dom, document, script, window } = fixture(payload(true));
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  const session = createSession(window, "test", {
    observationMs: 1000,
    debounceMs: 0,
  });
  onTestFinished(() => session.dispose());
  session.start();
  assert.equal(
    document.documentElement.dataset.readerReason,
    "page-data-preview-only",
  );
  script.textContent = JSON.stringify(payload());
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  script.textContent = JSON.stringify(payload(true));
  await waitFor(
    () =>
      assert.ok(
        document.documentElement.dataset.readerReason ===
          "page-data-preview-only",
      ),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
  script.textContent = JSON.stringify(payload());
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  const replacement = script.cloneNode() as HTMLScriptElement;
  replacement.textContent = JSON.stringify(payload(true));
  script.replaceWith(replacement);
  await waitFor(
    () =>
      assert.ok(
        document.documentElement.dataset.readerReason ===
          "page-data-preview-only",
      ),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.documentElement.dataset.readerReason,
    "page-data-preview-only",
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});

test("unrelated nested page data never substitutes for the current article", () => {
  const { dom, reconcile } = fixture({ recommendation: payload() });
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "preserved");
});

test("page-data inline text stays literal and oversized inventories are rejected", () => {
  const data = payload();
  const last = data.props.pageProps.articleData.flattenedBody.at(-1);
  assert.ok(last?.content);
  last.content = [{ text: '<img src=x onerror="alert(1)">' }];
  const { dom, document, reconcile } = fixture(data);
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "enhanced");
  const addition = document.querySelector('[data-reader="completion"]');
  assert.equal(addition?.children.length, 0);
  assert.equal(addition?.textContent, last.content[0]?.text);
  const excessive = payload();
  excessive.props.pageProps.articleData.flattenedBody = Array.from(
    { length: 1001 },
    () => ({
      __typename: "ParagraphArticleBody",
      type: "paragraph",
      content: [{ text: "Text" }],
    }),
  );
  const large = fixture(excessive);
  onTestFinished(() => large.dom.window.close());
  assert.equal(large.reconcile().status, "preserved");
});

test("only explicit publisher page data can certify completion", () => {
  for (const preview of [true, false]) {
    const { dom, document, script, reconcile } = fixture(payload(preview));
    onTestFinished(() => dom.window.close());
    const metadata = document.createElement("script");
    metadata.type = "application/ld+json";
    metadata.textContent = JSON.stringify({
      "@type": "Article",
      url: href,
      headline: "Title",
      articleBody: "Native opening paragraph.\nUnverified metadata ending.",
    });
    document.head.append(metadata);
    assert.equal(reconcile().status, preview ? "preserved" : "enhanced");
    script.remove();
    assert.equal(reconcile().status, "preserved");
    assert.equal(document.querySelector('[data-reader="completion"]'), null);
  }
});
