import { observeDocument } from "../src/observation.ts";
import { articleData } from "../tools/fixtures.ts";
import assert from "node:assert/strict";
import { afterEach, mock, onTestFinished, spyOn, test } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { createCompletion } from "../src/page.ts";
import { createSession } from "../src/session.ts";
import { appendPublisherData, waitFor } from "./fixtures.ts";

afterEach(() => {
  mock.restore();
});

test("nested mutation roots share one subtree inspection regardless of record order", async () => {
  const { dom, document } = fixture();
  onTestFinished(() => dom.window.close());
  let notifications = 0;
  let queries = 0;
  const { stop } = observeDocument(document, () => notifications++);
  onTestFinished(stop);
  const root = document.createElement("div");
  document.body.append(root);
  let parent = root;
  for (let index = 0; index < 20; index++) {
    const child = document.createElement("div");
    parent.append(child);
    const query = child.querySelector.bind(child);
    Object.defineProperty(child, "querySelector", {
      value: (selector: string) => {
        queries++;
        return query(selector);
      },
    });
    parent = child;
  }
  const query = root.querySelector.bind(root);
  Object.defineProperty(root, "querySelector", {
    value: (selector: string) => {
      queries++;
      return query(selector);
    },
  });
  await delay(0);
  assert.equal(notifications, 0);
  assert.equal(queries, 1);
  appendPublisherData(parent, {});
  root.remove();
  document.body.append(root);
  await delay(0);
  assert.equal(notifications, 1);
  assert.equal(queries, 2);
});

const href = "https://cn.wsj.com/articles/current";
function fixture() {
  const dom = new JSDOM(
    '<html lang="en"><h1>Title</h1><article><section><p>Opening paragraph.</p><button>Native control</button></section></article></html>',
    { url: href },
  );
  const document = dom.window.document;
  const script = appendPublisherData(
    document.head,
    articleData(href, "Title", ["Opening paragraph.", "Delivered ending."]),
  );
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

test("page observation filters unrelated changes and disconnects independently of completion", async () => {
  const { dom, document, script, completion, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "enhanced");
  let notifications = 0;
  const { stop } = observeDocument(document, () => notifications++);
  onTestFinished(stop);
  const inactive = document.createElement("script");
  inactive.id = "__NEXT_DATA__";
  inactive.type = "text/plain";
  inactive.textContent = "Unavailable input";
  document.head.append(inactive);
  document.querySelector("button")?.setAttribute("style", "color: blue");
  document.querySelector("p")?.setAttribute("class", "publisher-style");
  document.documentElement.dataset.readerProbe = "diagnostic";
  const metadata = document.createElement("script");
  metadata.id = "metadata";
  metadata.type = "application/json";
  document.head.append(metadata);
  metadata.id = "metadata-updated";
  metadata.type = "text/plain";
  document.documentElement.lang = "zh-CN";
  const unrelated = document.createElement("div");
  unrelated.textContent = "Unrelated page content";
  document.body.append(unrelated);
  await delay(0);
  inactive.textContent = "Still unavailable";
  unrelated.textContent = "Unrelated update";
  await delay(0);
  assert.equal(notifications, 0);
  script.textContent = (script.textContent ?? "").replace(
    "Delivered ending.",
    "Updated ending.",
  );
  await delay(0);
  assert.equal(notifications, 1);
  stop();
  stop();
  document.documentElement.lang = "zh-CN";
  await delay(0);
  assert.equal(notifications, 1);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  completion.reset();
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});

test("excluded media updates avoid audits while nested publisher sources remain observable", async () => {
  const { dom, document, script } = fixture();
  onTestFinished(() => dom.window.close());
  const figure = document.createElement("figure");
  const caption = document.createElement("figcaption");
  figure.append(caption);
  document.querySelector("article")?.append(figure);
  let notifications = 0;
  const { stop } = observeDocument(document, () => notifications++);
  onTestFinished(stop);
  for (let index = 0; index < 200; index++)
    caption.textContent = `Media update ${index}`;
  await delay(0);
  assert.equal(notifications, 0);
  const nested = script.cloneNode(true);
  caption.append(nested);
  await delay(0);
  assert.equal(notifications, 1);
  nested.textContent = "{}";
  await delay(0);
  assert.equal(notifications, 2);
});

test("article UI text stays outside the audit while inserted or edited paragraphs wake it", async () => {
  const { dom, document } = fixture();
  onTestFinished(() => dom.window.close());
  const article = document.querySelector("article")!;
  const wrapper = document.createElement("div");
  article.append(wrapper);
  let notifications = 0;
  const { stop } = observeDocument(document, () => notifications++);
  onTestFinished(stop);
  wrapper.innerHTML = "<span>Updated share control</span>";
  wrapper.firstElementChild!.firstChild!.nodeValue = "Share article";
  await delay(0);
  assert.equal(notifications, 0);
  wrapper.innerHTML = "<div><p>Replacement text</p></div>";
  await delay(0);
  assert.equal(notifications, 1);
  wrapper.querySelector("p")!.firstChild!.nodeValue = "Updated native text";
  await delay(0);
  assert.equal(notifications, 2);
  wrapper.replaceChildren();
  await delay(0);
  assert.equal(notifications, 3);
});

test("the verified title and anchor belong to the same article", () => {
  const { dom, document, completion, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const article = document.querySelector("article")!;
  const heading = document.querySelector("h1")!;
  heading.insertAdjacentHTML(
    "beforebegin",
    "<aside><article><h1>Title</h1><p>Opening paragraph.</p></article></aside>",
  );
  const sectionHeading = document.createElement("h1");
  sectionHeading.textContent = "Section title";
  heading.before(sectionHeading);
  heading.insertAdjacentHTML(
    "beforeend",
    "<svg><title>Icon metadata</title></svg>",
  );
  article.prepend(heading);
  assert.equal(reconcile().status, "enhanced");
  assert.equal(
    article.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  assert.equal(
    document.querySelector('aside [data-reader="completion"]'),
    null,
  );
  completion.reset();
  const duplicate = article.cloneNode(true);
  article.before(duplicate);
  assert.equal(reconcile().status, "preserved");
  assert.equal(document.querySelector('[data-reader="completion"]'), null);
});

test("completion waits for a native title and rejects ambiguous external headings", () => {
  const { dom, document, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const title = document.querySelector("h1")!;
  title.remove();
  assert.equal(reconcile().status, "preserved");
  const other = document.createElement("h1");
  other.textContent = "Section title";
  document.body.prepend(other, title);
  assert.equal(reconcile().status, "preserved");
  other.remove();
  assert.equal(reconcile().status, "enhanced");
});

test("session reconciles changed titles and nested source insertion or removal", async () => {
  const { dom, document, script, window } = fixture();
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
  const title = document.querySelector("h1");
  const paragraph = document.querySelector("p");
  assert.ok(title && paragraph);
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  title.textContent = "Different title";
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "preserved"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
  title.textContent = "Title";
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
    { interval: 1, timeout: 1000 },
  );
  const container = document.createElement("div");
  const conflict = script.cloneNode(true) as HTMLScriptElement;
  conflict.textContent = (script.textContent ?? "").replace(
    "Delivered ending.",
    "Different ending.",
  );
  container.append(conflict);
  document.head.append(container);
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "preserved"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
  container.remove();
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
    { interval: 1, timeout: 1000 },
  );
  assert.ok(paragraph.isConnected);
  session.dispose();
  script.textContent = (script.textContent ?? "").replace(
    "Delivered ending.",
    "After disposal.",
  );
  await delay(0);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});

test("unchanged delivered JSON is parsed once across repeated native DOM audits", () => {
  const { dom, document, script, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const parse = JSON.parse;
  let parses = 0;
  spyOn(JSON, "parse").mockImplementation((text: string) => {
    if (text === script.textContent) parses++;
    const value: unknown = parse(text);
    return value;
  });
  for (let index = 0; index < 20; index++) {
    document.querySelector("button")?.setAttribute("data-probe", String(index));
    assert.equal(reconcile().status, "enhanced");
  }
  assert.equal(reconcile(href + "?mod=tracking#note").status, "enhanced");
  assert.equal(parses, 1);
  script.textContent = (script.textContent ?? "").replace(
    "Delivered ending.",
    "Updated ending.",
  );
  assert.equal(reconcile().status, "enhanced");
  assert.equal(parses, 2);
});

test("unavailable bodies never traverse native paragraph text", () => {
  for (const input of [
    "{}",
    "{",
    JSON.stringify({
      props: {
        pageProps: {
          isSnippetView: true,
          articleData: {
            __typename: "Article",
            canonicalUrl: href,
          },
        },
      },
    }),
  ]) {
    const { dom, document, script, reconcile } = fixture();
    onTestFinished(() => dom.window.close());
    script.textContent = input;
    if (input.includes("isSnippetView")) {
      script.id = "__NEXT_DATA__";
      script.type = "application/json";
    }
    const paragraph = document.querySelector("p");
    assert.ok(paragraph);
    Object.defineProperty(paragraph, "textContent", {
      get() {
        throw new Error("Unverified body traversed");
      },
    });
    assert.equal(reconcile().status, "preserved");
  }
});

test("cached text never crosses article ownership", () => {
  const { dom, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "enhanced");
  assert.equal(reconcile(href + "-other").status, "preserved");
  assert.equal(reconcile().status, "enhanced");
});

test("reconciliation retracts owned text after new native text, conflicting data, changed titles or exclusions", () => {
  for (const change of ["body", "source", "title", "editable"]) {
    const { dom, document, script, reconcile } = fixture();
    onTestFinished(() => dom.window.close());
    const native = document.querySelector("p");
    assert.equal(reconcile().status, "enhanced");
    let publisher: Element | undefined;
    if (change === "body") {
      const paragraph = document.createElement("p");
      paragraph.textContent = "Publisher supplied different text.";
      document.querySelector("section")?.append(paragraph);
      publisher = paragraph;
    }
    if (change === "source") {
      const extra = script.cloneNode() as HTMLScriptElement;
      extra.textContent = (script.textContent ?? "").replace(
        "Delivered ending.",
        "Different ending.",
      );
      document.head.append(extra);
    }
    if (change === "title") {
      const title = document.querySelector("h1");
      assert.ok(title);
      title.textContent = "Different title";
    }
    if (change === "editable")
      document
        .querySelector("section")
        ?.setAttribute("contenteditable", "true");
    assert.equal(reconcile().status, "preserved", change);
    assert.equal(
      document.querySelectorAll('[data-reader="completion"]').length,
      0,
      change,
    );
    assert.ok(native?.isConnected);
    if (publisher) assert.ok(publisher.isConnected);
  }
});

test("source eligibility and article exclusions retract existing additions", async () => {
  for (const change of ["type", "id", "editable", "toolbar"]) {
    const { dom, document, script, window } = fixture();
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
      document.querySelectorAll('[data-reader="completion"]').length,
      1,
    );
    if (change === "type") script.type = "text/plain";
    if (change === "id") script.id = "unrelated-data";
    if (change === "editable")
      document
        .querySelector("section")
        ?.setAttribute("contenteditable", "true");
    if (change === "toolbar")
      document.querySelector("section")?.setAttribute("role", "toolbar");
    await waitFor(
      () =>
        assert.equal(
          document.documentElement.dataset.readerStatus,
          "preserved",
        ),
      { interval: 1, timeout: 1000 },
    );
    assert.equal(
      document.querySelectorAll('[data-reader="completion"]').length,
      0,
      change,
    );
    assert.equal(
      document.documentElement.dataset.readerStatus,
      "preserved",
      change,
    );
  }
});

test("malformed sources are cached and new valid text is reconsidered", () => {
  const { dom, script, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const valid = script.textContent;
  const parse = JSON.parse;
  let parses = 0;
  spyOn(JSON, "parse").mockImplementation((text: string) => {
    if (text === script.textContent) parses++;
    const value: unknown = parse(text);
    return value;
  });
  script.textContent = "{";
  for (let index = 0; index < 3; index++)
    assert.equal(reconcile().status, "preserved");
  assert.equal(parses, 1);
  script.textContent = valid;
  assert.equal(reconcile().status, "enhanced");
  assert.equal(parses, 2);
});

test("article-body scope attributes trigger reconciliation without altering unrelated native text", async () => {
  const { dom, document, window } = fixture();
  onTestFinished(() => dom.window.close());
  const section = document.querySelector("section");
  assert.ok(section);
  const body = document.createElement("div");
  body.append(...section.childNodes);
  section.replaceWith(body);
  const extra = document.createElement("p");
  extra.textContent = "Unrelated native text outside the body.";
  document.querySelector("article")?.append(extra);
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  const session = createSession(window, "test", {
    observationMs: 1000,
    debounceMs: 0,
  });
  onTestFinished(() => session.dispose());
  session.start();
  assert.equal(document.documentElement.dataset.readerStatus, "preserved");
  body.setAttribute("itemprop", "articleBody");
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(body.querySelectorAll('[data-reader="completion"]').length, 1);
  body.removeAttribute("itemprop");
  await waitFor(
    () =>
      assert.equal(document.documentElement.dataset.readerStatus, "preserved"),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
  assert.ok(extra.isConnected);
  assert.equal(extra.textContent, "Unrelated native text outside the body.");
});

test("structural class changes reconsider article body boundaries", async () => {
  for (const className of ["body-content", "FeatureContent_body__fixture"]) {
    const { dom, document, window } = fixture();
    onTestFinished(() => dom.window.close());
    const article = document.querySelector("article");
    const section = document.querySelector("section");
    assert.ok(article && section);
    const body = document.createElement("div");
    body.className = className;
    body.append(...section.childNodes);
    section.replaceWith(body);
    const unrelated = document.createElement("p");
    unrelated.textContent = "Outside the verified body.";
    article.append(unrelated);
    Object.defineProperty(dom.window, "navigation", {
      value: new dom.window.EventTarget(),
    });
    const session = createSession(window, "test", {
      observationMs: 1000,
      debounceMs: 0,
    });
    onTestFinished(() => session.dispose());
    session.start();
    assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
    body.classList.remove(className);
    await waitFor(
      () =>
        assert.equal(
          document.documentElement.dataset.readerStatus,
          "preserved",
        ),
      { interval: 1, timeout: 1000 },
    );
    assert.equal(
      document.querySelectorAll('[data-reader="completion"]').length,
      0,
    );
    body.classList.add(className);
    await waitFor(
      () =>
        assert.equal(document.documentElement.dataset.readerStatus, "enhanced"),
      { interval: 1, timeout: 1000 },
    );
  }
});
