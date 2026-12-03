import { articleData } from "../tools/fixtures.ts";
import assert from "node:assert/strict";
import { afterEach, mock, onTestFinished, spyOn, test, vi } from "bun:test";
import { JSDOM } from "jsdom";
import { createCompletion } from "../src/page.ts";
import { createSession } from "../src/session.ts";
import { appendPublisherData } from "./fixtures.ts";

afterEach(() => {
  mock.restore();
  vi.useRealTimers();
});

const href = "https://cn.wsj.com/articles/current";
function source(body: string) {
  return articleData(href, "Title", body.split(/\r?\n+/u));
}
function fixture() {
  const dom = new JSDOM(
    '<h1>Title</h1><article><section><p><a href="#note">Native opening link</a> with enough text for an exact match…</p><video controls></video><button>Native control</button></section></article>',
    { url: href },
  );
  const document = dom.window.document;
  const paragraph = document.querySelector("p");
  assert.ok(paragraph);
  const prefix = (paragraph.textContent ?? "").slice(0, -1);
  const script = appendPublisherData(
    document.head,
    source(prefix + " plus the verified ending.\nSecond complete paragraph."),
  );
  const completion = createCompletion(document);
  const reconcile = () =>
    completion.reconcile(href, new AbortController().signal);
  return {
    completion,
    reconcile,
    dom,
    document,
    paragraph,
    prefix,
    script,
    window: dom.window as unknown as Window,
  };
}

test("partial completion retains native nodes and reset restores the original text node", () => {
  const { dom, document, paragraph, reconcile, completion } = fixture();
  onTestFinished(() => dom.window.close());
  const link = paragraph.querySelector("a");
  const nativeTail = paragraph.lastChild;
  let clicks = 0;
  link?.addEventListener("click", (event) => {
    event.preventDefault();
    clicks++;
  });
  const before = document.body.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  const additions = [
    ...document.querySelectorAll('[data-reader="completion"]'),
  ];
  assert.equal(additions.length, 2);
  assert.ok(nativeTail?.isConnected && link?.isConnected);
  assert.ok(paragraph.textContent?.endsWith("plus the verified ending."));
  assert.equal(reconcile().status, "enhanced");
  assert.deepEqual(
    [...document.querySelectorAll('[data-reader="completion"]')],
    additions,
  );
  link?.click();
  assert.equal(clicks, 1);
  completion.reset();
  assert.equal(document.body.innerHTML, before);
  assert.equal(paragraph.lastChild, nativeTail);
});
test("an ellipsis inside an interactive element is preserved", () => {
  const { dom, document, paragraph, prefix, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  paragraph.replaceChildren();
  const link = document.createElement("a");
  link.href = "#note";
  link.textContent = prefix + "…";
  paragraph.append(link);
  const before = document.body.innerHTML;
  assert.deepEqual(reconcile(), {
    status: "preserved",
    reason: "unsafe-or-stale-commit",
  });
  assert.equal(document.body.innerHTML, before);
});
test("single-string bodies complete existing multiple paragraphs without replacing them", () => {
  const { dom, document, paragraph, script, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  paragraph.textContent =
    "A complete native opening paragraph with an unambiguous prefix.";
  const second = document.createElement("p");
  second.textContent = "The second native paragraph stops here";
  paragraph.after(second);
  script.textContent = JSON.stringify(
    source(
      paragraph.textContent +
        " " +
        second.textContent +
        " and continues in the delivered body.",
    ),
  );
  assert.equal(reconcile().status, "enhanced");
  const additions = [
    ...document.querySelectorAll('[data-reader="completion"]'),
  ];
  assert.equal(additions.length, 1);
  assert.equal(additions[0]?.localName, "span");
  assert.ok(paragraph.isConnected && second.isConnected);
  const before = document.body.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  assert.equal(document.body.innerHTML, before);
});
test("a failed multi-part DOM commit rolls back its native-text edit", () => {
  const { dom, document, paragraph, reconcile, completion } = fixture();
  onTestFinished(() => dom.window.close());
  const before = document.body.innerHTML;
  const after = spyOn(paragraph, "after").mockImplementation(() => {
    throw new Error("Forced DOM commit failure");
  });
  assert.throws(() => reconcile(), /Forced DOM commit failure/u);
  assert.equal(document.body.innerHTML, before);
  after.mockRestore();
  assert.equal(reconcile().status, "enhanced");
  completion.reset();
  assert.equal(document.body.innerHTML, before);
});
test("an inline insertion failure restores the native ellipsis before a retry", () => {
  const { dom, document, paragraph, reconcile, completion } = fixture();
  onTestFinished(() => dom.window.close());
  const before = document.body.innerHTML;
  const append = spyOn(paragraph, "append").mockImplementation(() => {
    throw new Error("Forced inline insertion failure");
  });
  assert.throws(() => reconcile(), /Forced inline insertion failure/u);
  assert.equal(document.body.innerHTML, before);
  append.mockRestore();
  assert.equal(reconcile().status, "enhanced");
  completion.reset();
  assert.equal(document.body.innerHTML, before);
});
test("partial completion remains stable and reconciles changed delivered text", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script, paragraph, prefix } = fixture();
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  const session = createSession(window, "test", {
    observationMs: 500,
    debounceMs: 0,
  });
  onTestFinished(() => session.dispose());
  session.start();
  const continuation = paragraph.querySelector('[data-reader="completion"]');
  assert.ok(continuation);
  await Promise.resolve();
  vi.advanceTimersByTime(0);
  assert.equal(
    paragraph.querySelector('[data-reader="completion"]'),
    continuation,
  );
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  script.textContent = JSON.stringify(
    source(prefix + " with an updated ending.\nSecond complete paragraph."),
  );
  await Promise.resolve();
  vi.advanceTimersByTime(0);
  assert.ok(paragraph.textContent?.endsWith("with an updated ending."));
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    2,
  );
  session.dispose();
  assert.ok(paragraph.textContent?.endsWith("match…"));
});
test("editable article paragraphs are never completion targets", () => {
  const { dom, paragraph, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  paragraph.setAttribute("contenteditable", "true");
  assert.equal(reconcile().status, "preserved");
});

test("cancellation during insertion retracts only the still-owned writes", () => {
  const { dom, document, paragraph, completion } = fixture();
  onTestFinished(() => dom.window.close());
  const controller = new AbortController();
  const originalText = paragraph.textContent;
  const after = paragraph.after.bind(paragraph);
  spyOn(paragraph, "after").mockImplementation((...nodes) => {
    after(...nodes);
    const ending = nodes[0];
    assert.ok(ending);
    assert.ok(ending instanceof dom.window.HTMLElement);
    ending.textContent = "Publisher replacement";
    controller.abort();
  });
  assert.deepEqual(completion.reconcile(href, controller.signal), {
    status: "preserved",
    reason: "cancelled",
  });
  assert.equal(paragraph.textContent, originalText);
  assert.equal(paragraph.querySelector('[data-reader="completion"]'), null);
  assert.equal(document.querySelectorAll("article p").length, 2);
  assert.equal(
    paragraph.nextElementSibling?.textContent,
    "Publisher replacement",
  );
});

test("reset leaves native text in its publisher-assigned location and state", () => {
  const { dom, document, paragraph, completion, reconcile } = fixture();
  onTestFinished(() => dom.window.close());
  const tail = paragraph.lastChild;
  assert.ok(tail);
  assert.equal(reconcile().status, "enhanced");
  const text = tail.textContent;
  document.querySelector("button")?.append(tail);
  completion.reset();
  assert.equal(tail.parentElement, document.querySelector("button"));
  assert.equal(tail.textContent, text);
  assert.equal(document.querySelector('[data-reader="completion"]'), null);
});
