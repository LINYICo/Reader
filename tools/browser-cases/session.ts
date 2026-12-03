import { assert, check, payload, sleep, until } from "./fixture.ts";

export const contextInvalidation = check(
  "Extension context invalidation releases owned text and stops later processing",
  async (window, load) => {
    const doc = window.document;
    let id: string | undefined = "synthetic-extension";
    Object.defineProperty(window, "browser", {
      value: {
        runtime: {
          get id() {
            return id;
          },
        },
      },
    });
    const anchor = doc.querySelector("#anchor");
    await load();
    assert(
      doc.documentElement.dataset.readerStatus === "enhanced",
      "Missing initial completion",
    );
    id = undefined;
    const source = doc.querySelector("#__NEXT_DATA__");
    assert(source, "Missing source");
    source.textContent = payload(
      window.location.href,
      "Opening paragraph.\nLater body.",
    );
    await until(
      () =>
        doc.documentElement.dataset.readerReason ===
        "extension-context-invalidated",
    );
    assert(
      anchor?.isConnected && !doc.querySelector('[data-reader="completion"]'),
      "Context cleanup lost native text or retained additions",
    );
    id = "synthetic-extension";
    source.textContent = payload(window.location.href);
    await sleep(150);
    assert(
      !doc.querySelector('[data-reader="completion"]'),
      "Disposed content resumed",
    );
  },
);

export const observationDeadline = check(
  "WSJ observation and idle context checks expire with real timers",
  async (window, load) => {
    const doc = window.document;
    const data = doc.querySelector("#__NEXT_DATA__");
    assert(data, "Data missing");
    let checks = 0;
    Object.defineProperty(window, "browser", {
      value: {
        runtime: {
          get id() {
            checks++;
            return "synthetic-extension";
          },
        },
      },
    });
    data.textContent = "{}";
    await load();
    await sleep(30500);
    const stopped = checks;
    data.textContent = payload();
    await sleep(1100);
    assert(
      checks === stopped,
      "Idle WSJ context polling survived its observation window",
    );
    assert(
      doc.documentElement.dataset.readerStatus === "preserved" &&
        !doc.querySelector('[data-reader="completion"]'),
      "Observation survived deadline",
    );
  },
  { observationWindow: true },
);

export const navigation = check(
  "Native Navigation API handles ignored routes and back/forward",
  async (window, load) => {
    const doc = window.document;
    await load();
    const data = doc.querySelector("#__NEXT_DATA__");
    assert(data, "Data missing");
    window.history.pushState({}, "", "/video/fixture");
    await until(() => doc.documentElement.dataset.readerStatus === "ignored");
    assert(
      !doc.querySelector('[data-reader="completion"]'),
      "Previous route additions retained",
    );
    data.textContent = payload("/articles/returned");
    window.history.pushState({}, "", "/articles/returned");
    await until(() => doc.documentElement.dataset.readerStatus === "enhanced");
    window.history.pushState({}, "", "/articles/returned?q=1#note");
    assert(
      doc.querySelectorAll('[data-reader="completion"]').length === 2,
      "Tracking navigation duplicated content",
    );
    window.history.back();
    await until(() => window.location.search === "");
    window.history.back();
    await until(() => doc.documentElement.dataset.readerStatus === "ignored");
    window.history.forward();
    await until(() => doc.documentElement.dataset.readerStatus === "enhanced");
  },
);
