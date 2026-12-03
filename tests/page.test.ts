import assert from "node:assert/strict";
import { onTestFinished, test } from "bun:test";
import { page, source, text, href } from "./fixtures.ts";
test("completion preserves native node identity, media, controls and event listeners", () => {
  const { dom, document, reconcile } = page();
  onTestFinished(() => dom.window.close());
  const originals = [...document.querySelectorAll("article *")];
  document.querySelector("p")?.classList.add("native-paragraph");
  const button = document.querySelector("button");
  let clicks = 0;
  button?.addEventListener("click", () => clicks++);
  assert.equal(reconcile().status, "enhanced");
  const additions = [
    ...document.querySelectorAll('[data-reader="completion"]'),
  ];
  assert.equal(additions.length, 2);
  assert.ok(additions.every((node) => node.className === "native-paragraph"));
  assert.ok(originals.every((node) => node.isConnected));
  button?.click();
  assert.equal(clicks, 1);
  const before = document.body.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  assert.equal(document.body.innerHTML, before);
  assert.deepEqual(
    [...document.querySelectorAll('[data-reader="completion"]')],
    additions,
  );
});
test("delivered markup is appended literally, never interpreted as HTML", () => {
  const { dom, document, script, reconcile } = page();
  onTestFinished(() => dom.window.close());
  script.textContent = JSON.stringify(
    source(text[0] + "\n<img src=x onerror=alert(1)>"),
  );
  assert.equal(reconcile().status, "enhanced");
  const addition = document.querySelector('[data-reader="completion"]');
  assert.equal(addition?.textContent, "<img src=x onerror=alert(1)>");
  assert.equal(addition?.children.length, 0);
});
test("reconciliation preserves the page after cancellation, mismatched route, unavailable source or target", () => {
  for (const change of ["abort", "route", "source", "target", "text"]) {
    const { dom, document, script, reconcile } = page();
    onTestFinished(() => dom.window.close());
    const controller = new AbortController();
    let address = href;
    if (change === "abort") controller.abort();
    if (change === "route") address = href + "-next";
    if (change === "source") script.textContent = "{}";
    if (change === "target") document.querySelector("article")?.remove();
    if (change === "text") document.querySelector("p")?.append("Edited");
    const before = document.body.innerHTML;
    assert.equal(
      reconcile(address, controller.signal).status,
      "preserved",
      change,
    );
    assert.equal(document.body.innerHTML, before, change);
  }
});
test("reset removes only untouched additions and is idempotent", () => {
  const { dom, document, reconcile, completion } = page();
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "enhanced");
  const modified = document.querySelector('[data-reader="completion"]');
  assert.ok(modified);
  modified.textContent = "Publisher edited this node";
  completion.reset();
  completion.reset();
  assert.ok(modified.isConnected);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
});
test("publisher markup, attributes, and relocated completion nodes transfer ownership", () => {
  for (const change of ["markup", "attribute", "marker", "parent", "article"]) {
    const { dom, document, reconcile, completion } = page();
    onTestFinished(() => dom.window.close());
    assert.equal(reconcile().status, "enhanced");
    const addition = document.querySelector('[data-reader="completion"]');
    assert.ok(addition);
    let clicks = 0;
    if (change === "markup") {
      const control = document.createElement("button");
      control.setAttribute("aria-label", "Publisher control");
      control.addEventListener("click", () => clicks++);
      addition.append(control);
    }
    if (change === "attribute") addition.setAttribute("id", "publisher-anchor");
    if (change === "marker") addition.removeAttribute("data-reader");
    if (change === "parent")
      document.querySelector("article")?.append(addition);
    if (change === "article") document.body.append(addition);
    const parent = addition.parentNode;
    const markup = addition.outerHTML;
    completion.reset();
    completion.reset();
    assert.ok(addition.isConnected, change);
    assert.equal(addition.parentNode, parent, change);
    assert.equal(addition.outerHTML, markup, change);
    if (change === "markup") {
      addition.querySelector("button")?.click();
      assert.equal(clicks, 1);
    }
  }
});
test("adopted completion nodes are audited as native content", () => {
  const { dom, document, reconcile } = page();
  onTestFinished(() => dom.window.close());
  assert.equal(reconcile().status, "enhanced");
  for (const node of document.querySelectorAll('[data-reader="completion"]'))
    node.removeAttribute("data-reader");
  const before = document.body.innerHTML;
  assert.equal(reconcile().status, "native");
  assert.equal(document.body.innerHTML, before);
});
test("a new article target cannot orphan the previous completion records", () => {
  const { dom, document, reconcile, completion } = page();
  onTestFinished(() => dom.window.close());
  const original = document.querySelector("article");
  assert.ok(original);
  const before = original.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  const next = document.createElement("article");
  next.innerHTML = "<section><p>First native paragraph.</p></section>";
  next.prepend(document.querySelector("h1")!);
  original.before(next);
  assert.equal(reconcile().status, "enhanced");
  assert.equal(original.innerHTML, before);
  assert.equal(next.querySelectorAll('[data-reader="completion"]').length, 2);
  completion.reset();
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});
test("a native replacement target is not reported as owned completion", () => {
  const { dom, document, reconcile, completion } = page();
  onTestFinished(() => dom.window.close());
  const original = document.querySelector("article");
  assert.ok(original);
  const before = original.innerHTML;
  assert.equal(reconcile().status, "enhanced");
  const next = document.createElement("article");
  next.innerHTML =
    "<section>" +
    text.map((value) => `<p>${value}</p>`).join("") +
    "</section>";
  next.prepend(document.querySelector("h1")!);
  original.before(next);
  const native = next.innerHTML;
  assert.equal(reconcile().status, "native");
  assert.equal(original.innerHTML, before);
  completion.reset();
  assert.equal(next.innerHTML, native);
});

test("a failed post-commit paragraph audit retracts committed additions", () => {
  const { dom, document, reconcile } = page();
  onTestFinished(() => dom.window.close());
  const anchor = document.querySelector("article p");
  assert.ok(anchor);
  const before = document.body.innerHTML;
  Object.defineProperty(anchor, "textContent", {
    get() {
      if (document.querySelector('[data-reader="completion"]'))
        throw new Error("Publisher paragraph getter failed");
      return text[0];
    },
  });
  assert.throws(reconcile, /Publisher paragraph getter failed/u);
  assert.equal(document.querySelector('[data-reader="completion"]'), null);
  assert.equal(document.body.innerHTML, before);
  assert.ok(anchor.isConnected);
});

test("paragraph eligibility respects exclusions on or outside the article", () => {
  for (const target of ["outside", "article", "paragraph"]) {
    const { dom, document, reconcile } = page();
    onTestFinished(() => dom.window.close());
    const article = document.querySelector("article");
    assert.ok(article);
    if (target === "outside") {
      const wrapper = document.createElement("div");
      wrapper.setAttribute("contenteditable", "true");
      article.before(wrapper);
      wrapper.append(article);
    } else {
      const node = target === "article" ? article : article.querySelector("p");
      node?.setAttribute("role", "toolbar");
    }
    const before = document.body.innerHTML;
    assert.equal(reconcile().status, "preserved", target);
    assert.equal(document.body.innerHTML, before, target);
  }
});
