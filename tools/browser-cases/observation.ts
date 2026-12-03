import { assert, check, payload, sleep, until } from "./fixture.ts";

export const observationScenarios = [
  check(
    "Native mutation records retain old attributes and moved-node identity",
    async (window, load) => {
      const doc = window.document;
      const section = doc.querySelector("section");
      const anchor = doc.querySelector("#anchor");
      assert(section && anchor, "Missing native nodes");
      const records: MutationRecord[] = [];
      const Observer = (
        window as Window & { MutationObserver: typeof MutationObserver }
      ).MutationObserver;
      const observer = new Observer((batch) => records.push(...batch));
      observer.observe(section, {
        attributes: true,
        attributeOldValue: true,
        childList: true,
        subtree: true,
      });
      try {
        const next = anchor.nextSibling;
        section.className = "first";
        section.className = "second";
        const container = doc.createElement("div");
        section.append(container);
        container.append(anchor);
        section.insertBefore(anchor, next);
        container.remove();
        await sleep(0);
        const attributes = records.filter(
          (record) => record.type === "attributes",
        );
        assert(
          attributes.length === 2 &&
            attributes[0]?.oldValue === null &&
            attributes[1]?.oldValue === "first",
          "Old attribute values were not retained in order",
        );
        assert(
          records.some((record) => [...record.removedNodes].includes(anchor)) &&
            records.some((record) => [...record.addedNodes].includes(anchor)),
          "Moved-node identity was lost",
        );
      } finally {
        observer.disconnect();
      }
      await load();
      assert(
        anchor.isConnected &&
          doc.documentElement.dataset.readerStatus === "enhanced",
        "Mutation batch prevented completion",
      );
    },
  ),
  check(
    "Publisher data is parsed once across unrelated native and language changes",
    async (window, load) => {
      const doc = window.document;
      doc.documentElement.lang = "en";
      const data = doc.querySelector<HTMLScriptElement>("#__NEXT_DATA__");
      const button = doc.querySelector("#control");
      assert(data && button, "Fixture missing");
      const json = (window as unknown as { JSON: typeof JSON }).JSON;
      const parse = json.parse;
      let parses = 0;
      json.parse = (text: string) => {
        if (text === data.textContent) parses++;
        const value: unknown = parse(text);
        return value;
      };
      try {
        await load();
        button.append(doc.createTextNode(" Updated"));
        await sleep(180);
        assert(parses === 1, "Unchanged source was reparsed");
        assert(
          doc.documentElement.dataset.readerStatus === "enhanced",
          "Completion missing",
        );
        doc.documentElement.lang = "zh-CN";
        await sleep(180);
        assert(
          Number(parses) === 1 &&
            doc.documentElement.dataset.readerStatus === "enhanced",
          "Unrelated language changes invalidated publisher data",
        );
        let audits = 0;
        const query = doc.querySelectorAll.bind(doc);
        Object.defineProperty(doc, "querySelectorAll", {
          configurable: true,
          value: (selector: string) => {
            audits++;
            return query.call(doc, selector);
          },
        });
        const caption = doc.querySelector("figcaption");
        assert(caption, "Media caption missing");
        for (let index = 0; index < 200; index++)
          caption.textContent = `Media update ${index}`;
        await sleep(180);
        Object.defineProperty(doc, "querySelectorAll", {
          configurable: true,
          value: query,
        });
        assert(audits === 0, "Excluded media updates scheduled article audits");
        data.textContent = payload(
          window.location.href,
          "Opening paragraph.\nUpdated ending.",
        );
        await until(
          () =>
            doc.querySelector('[data-reader="completion"]')?.textContent ===
            "Updated ending.",
        );
        assert(Number(parses) === 2, "Changed publisher data was not parsed");
      } finally {
        json.parse = parse;
      }
    },
  ),
  check(
    "Source eligibility and toolbar changes reconcile only owned text",
    async (window, load) => {
      const doc = window.document;
      const data = doc.querySelector<HTMLScriptElement>("#__NEXT_DATA__");
      const section = doc.querySelector("section");
      assert(data && section, "Fixture missing");
      const originals = [...doc.querySelectorAll("article *")];
      await load();
      await sleep(180);
      const Observer = (
        window as Window & { MutationObserver: typeof MutationObserver }
      ).MutationObserver;
      let statusChanges = 0;
      const diagnostics = new Observer((records) => {
        statusChanges += records.length;
      });
      diagnostics.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ["data-reader-status"],
      });
      try {
        const inactive = doc.createElement("script");
        inactive.id = "__NEXT_DATA__";
        inactive.type = "text/plain";
        inactive.textContent = "Unavailable input";
        doc.head.append(inactive);
        section.setAttribute("style", "color: inherit");
        doc.documentElement.dataset.readerProbe = "diagnostic";
        await sleep(180);
        inactive.textContent = "Still unavailable";
        await sleep(180);
        assert(
          statusChanges === 0,
          "Unrelated changes scheduled reconciliation",
        );
        inactive.remove();
      } finally {
        diagnostics.disconnect();
      }
      const title = doc.querySelector("h1");
      assert(title, "Title missing");
      title.textContent = "Different title";
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      title.textContent = "Fixture title";
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      const container = doc.createElement("div");
      const conflict = data.cloneNode(true) as HTMLScriptElement;
      conflict.textContent = payload(
        "/articles/fixture",
        "Opening paragraph.\nConflicting ending.",
      );
      container.append(conflict);
      doc.head.append(container);
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Conflicting source retained additions",
      );
      container.remove();
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      data.type = "text/plain";
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Ineligible source retained additions",
      );
      data.type = "application/json";
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      data.id = "unrelated-data";
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      data.id = "__NEXT_DATA__";
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      section.setAttribute("role", "toolbar");
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Toolbar text was completed",
      );
      assert(
        originals.every((node) => node.isConnected),
        "Native nodes lost",
      );
    },
  ),
];
