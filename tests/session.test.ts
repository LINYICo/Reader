import assert from "node:assert/strict";
import { afterEach, mock, onTestFinished, spyOn, test, vi } from "bun:test";
import { page, source, text, waitFor } from "./fixtures.ts";
import { createSession } from "../src/session.ts";

afterEach(() => {
  mock.restore();
  vi.useRealTimers();
});

test("unchanged processing state produces no repeated diagnostic mutations", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script } = page();
  onTestFinished(() => dom.window.close());
  Object.defineProperty(window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  const session = createSession(window, "test", {
    observationMs: 1000,
    debounceMs: 0,
  });
  onTestFinished(() => session.dispose());
  session.start();
  let mutations = 0;
  const observer = new dom.window.MutationObserver((records) => {
    mutations += records.length;
  });
  observer.observe(document.documentElement, { attributes: true });
  onTestFinished(() => observer.disconnect());
  script.textContent += " ";
  await Promise.resolve();
  vi.advanceTimersByTime(0);
  await Promise.resolve();
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  assert.equal(mutations, 0);
});

test("invalidated extension contexts release observation, timers, and owned additions", async () => {
  vi.useFakeTimers();
  for (const throws of [false, true]) {
    const { dom, document, window, script } = page();
    onTestFinished(() => dom.window.close());
    Object.defineProperty(dom.window, "navigation", {
      value: new dom.window.EventTarget(),
    });
    let valid = true;
    let checks = 0;
    const session = createSession(
      window,
      "test",
      { observationMs: 30000, debounceMs: 0 },
      () => {
        checks++;
        if (!valid && throws) throw new Error("Invalidated context");
        return valid;
      },
    );
    onTestFinished(() => session.dispose());
    session.start();
    assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
    valid = false;
    vi.advanceTimersByTime(1000);
    assert.equal(
      document.documentElement.dataset.readerReason,
      "extension-context-invalidated",
    );
    assert.equal(
      document.querySelectorAll('[data-reader="completion"]').length,
      0,
    );
    const stopped = checks;
    script.textContent = JSON.stringify(
      source("First native paragraph.\nLater body."),
    );
    await Promise.resolve();
    vi.advanceTimersByTime(30000);
    assert.equal(checks, stopped);
    assert.equal(
      document.querySelectorAll('[data-reader="completion"]').length,
      0,
    );
    session.dispose();
  }
});

test("pagehide suspends context checks and persisted pageshow rejects an invalid context", () => {
  vi.useFakeTimers();
  const { dom, document, window } = page();
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  let valid = true;
  let checks = 0;
  const session = createSession(window, "test", undefined, () => {
    checks++;
    return valid;
  });
  onTestFinished(() => session.dispose());
  session.start();
  window.dispatchEvent(
    new dom.window.PageTransitionEvent("pagehide", { persisted: true }),
  );
  const paused = checks;
  valid = false;
  vi.advanceTimersByTime(5000);
  assert.equal(checks, paused);
  window.dispatchEvent(
    new dom.window.PageTransitionEvent("pageshow", { persisted: true }),
  );
  assert.equal(
    document.documentElement.dataset.readerReason,
    "extension-context-invalidated",
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});
test("unsupported browser preserves the page and exposes an explicit diagnostic", () => {
  const { dom, document, window } = page();
  onTestFinished(() => dom.window.close());
  const before = document.body.innerHTML;
  const session = createSession(window, "test");
  onTestFinished(() => session.dispose());
  session.start();
  assert.equal(document.documentElement.dataset.readerStatus, "unsupported");
  assert.equal(
    document.documentElement.dataset.readerReason,
    "navigation-api-unavailable",
  );
  assert.equal(document.body.innerHTML, before);
});
test("session reacts to changed delivered text and removes stale additions on navigation", async () => {
  const { dom, document, window, script } = page();
  onTestFinished(() => dom.window.close());
  const navigation = new dom.window.EventTarget();
  Object.defineProperty(dom.window, "navigation", { value: navigation });
  const session = createSession(window, "test", {
    observationMs: 1000,
    debounceMs: 0,
  });
  onTestFinished(() => session.dispose());
  session.start();
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  script.textContent = JSON.stringify(
    source(text[0] + "\nChanged continuation."),
  );
  await waitFor(
    () =>
      assert.ok(
        document.querySelector('[data-reader="completion"]')?.textContent ===
          "Changed continuation.",
      ),
    { interval: 1, timeout: 1000 },
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  assert.equal(
    document.querySelector('[data-reader="completion"]')?.textContent,
    "Changed continuation.",
  );
  dom.window.history.pushState({}, "", "/video/example");
  navigation.dispatchEvent(new dom.window.Event("currententrychange"));
  assert.equal(document.documentElement.dataset.readerStatus, "ignored");
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});
test("ignored loopback routes allocate no MutationObserver and preserve original content", () => {
  const { dom, document, window } = page();
  onTestFinished(() => dom.window.close());
  dom.reconfigure({ url: "http://127.0.0.1/livecoverage/example" });
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  Object.defineProperty(dom.window, "MutationObserver", {
    value: class {
      constructor() {
        throw new Error("Unexpected observation");
      }
    },
  });
  const before = document.body.innerHTML;
  const session = createSession(window, "test");
  onTestFinished(() => session.dispose());
  session.start();
  assert.equal(document.documentElement.dataset.readerStatus, "ignored");
  assert.equal(document.body.innerHTML, before);
});
test("mutation bursts share one timer and reconcile the latest delivered body", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script } = page();
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  script.textContent = "{}";
  const session = createSession(window, "test");
  onTestFinished(() => session.dispose());
  session.start();
  script.textContent = JSON.stringify(source());
  await Promise.resolve();
  vi.advanceTimersByTime(79);
  assert.equal(document.documentElement.dataset.readerStatus, "preserved");
  script.textContent = JSON.stringify(source(text[0] + "\nLatest ending."));
  await Promise.resolve();
  vi.advanceTimersByTime(1);
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    1,
  );
  assert.equal(
    document.querySelector('[data-reader="completion"]')?.textContent,
    "Latest ending.",
  );
});
test("observation deadline flushes pending hydration and stops later changes", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script } = page();
  onTestFinished(() => dom.window.close());
  Object.defineProperty(dom.window, "navigation", {
    value: new dom.window.EventTarget(),
  });
  script.textContent = "{}";
  const session = createSession(window, "test", {
    observationMs: 15,
    debounceMs: 100,
  });
  onTestFinished(() => session.dispose());
  session.start();
  script.textContent = JSON.stringify(source());
  await Promise.resolve();
  vi.advanceTimersByTime(14);
  assert.equal(document.documentElement.dataset.readerStatus, "preserved");
  vi.advanceTimersByTime(1);
  assert.equal(document.documentElement.dataset.readerStatus, "enhanced");
  script.textContent = "{}";
  await Promise.resolve();
  vi.advanceTimersByTime(100);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    2,
  );
});

test("pagehide cancels observation and persisted pageshow reconciles owned content", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script } = page();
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
  const original = document.querySelector("button");
  dom.window.dispatchEvent(
    new dom.window.PageTransitionEvent("pagehide", { persisted: true }),
  );
  script.textContent = JSON.stringify(source(text[0] + "\nRestored content."));
  await Promise.resolve();
  vi.advanceTimersByTime(100);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    2,
  );
  dom.window.dispatchEvent(
    new dom.window.PageTransitionEvent("pageshow", { persisted: true }),
  );
  assert.equal(
    document.querySelector('[data-reader="completion"]')?.textContent,
    "Restored content.",
  );
  assert.ok(original?.isConnected);
});

test("nonpersisted pagehide releases completion records, listeners, and timers", async () => {
  vi.useFakeTimers();
  const { dom, document, window, script } = page();
  onTestFinished(() => dom.window.close());
  const navigation = new dom.window.EventTarget();
  Object.defineProperty(window, "navigation", { value: navigation });
  const windowRemoval = mock(window.removeEventListener.bind(window));
  const navigationRemoval = mock(
    navigation.removeEventListener.bind(navigation),
  );
  const documentRemoval = mock(document.removeEventListener.bind(document));
  Object.defineProperty(window, "removeEventListener", {
    value: windowRemoval,
    configurable: true,
  });
  Object.defineProperty(navigation, "removeEventListener", {
    value: navigationRemoval,
    configurable: true,
  });
  Object.defineProperty(document, "removeEventListener", {
    value: documentRemoval,
    configurable: true,
  });
  let checks = 0;
  const session = createSession(
    window,
    "test",
    { observationMs: 1000, debounceMs: 0 },
    () => {
      checks++;
      return true;
    },
  );
  onTestFinished(() => session.dispose());
  session.start();
  window.dispatchEvent(
    new dom.window.PageTransitionEvent("pagehide", { persisted: false }),
  );
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
  assert.equal(windowRemoval.mock.calls.length, 3);
  assert.equal(navigationRemoval.mock.calls.length, 1);
  assert.equal(documentRemoval.mock.calls.length, 0);
  const stopped = checks;
  script.textContent = JSON.stringify(source());
  navigation.dispatchEvent(new dom.window.Event("currententrychange"));
  window.dispatchEvent(
    new dom.window.PageTransitionEvent("pageshow", { persisted: true }),
  );
  await Promise.resolve();
  vi.advanceTimersByTime(30000);
  assert.equal(checks, stopped);
  assert.equal(
    document.querySelectorAll('[data-reader="completion"]').length,
    0,
  );
});

test("WSJ stops idle context polling after its final audit while retaining owned-text cleanup", () => {
  vi.useFakeTimers();
  spyOn(console, "error").mockImplementation(() => {});
  for (const mode of ["native", "unavailable", "enhanced", "error"]) {
    const { dom, document, window, script } = page();
    onTestFinished(() => dom.window.close());
    const navigation = new dom.window.EventTarget();
    Object.defineProperty(window, "navigation", { value: navigation });
    if (mode === "unavailable") script.textContent = "{}";
    if (mode === "native") {
      for (const value of text.slice(1)) {
        const paragraph = document.createElement("p");
        paragraph.textContent = value;
        document.querySelector("section")?.append(paragraph);
      }
    }
    if (mode === "error")
      Object.defineProperty(document.querySelector("p"), "textContent", {
        get() {
          throw new Error("Intentional audit failure");
        },
      });
    let checks = 0;
    let valid = true;
    const session = createSession(
      window,
      "test",
      { observationMs: 100, debounceMs: 0 },
      () => {
        checks++;
        return valid;
      },
    );
    onTestFinished(() => session.dispose());
    session.start();
    vi.advanceTimersByTime(100);
    const stopped = checks;
    vi.advanceTimersByTime(5000);
    if (mode === "enhanced" || mode === "error") assert.ok(checks > stopped);
    else assert.equal(checks, stopped, mode);
    valid = false;
    navigation.dispatchEvent(new dom.window.Event("currententrychange"));
    assert.equal(
      document.documentElement.dataset.readerReason,
      "extension-context-invalidated",
    );
    assert.equal(document.querySelector('[data-reader="completion"]'), null);
    session.dispose();
  }
});
