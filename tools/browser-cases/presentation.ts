import { assert, check, payload, until } from "./fixture.ts";

export const presentationScenarios = [
  check(
    "WSJ recovers scrolling only when its consent container is hidden",
    async (window, load) => {
      const doc = window.document;
      const root = doc.documentElement;
      const body = doc.body;
      body.style.minHeight = "1800px";
      root.classList.add("sp-message-open");
      const message = doc.createElement("div");
      message.id = "sp_message_container_1";
      message.style.display = "none";
      const frame = doc.createElement("iframe");
      frame.id = "sp_message_iframe_1";
      message.append(frame);
      body.append(message);
      for (const href of ["/wsj-consent-fixture.css", "/wsj.css"])
        await new Promise<void>((resolve, reject) => {
          const sheet = doc.createElement("link");
          sheet.rel = "stylesheet";
          sheet.href = href;
          sheet.onload = () => resolve();
          sheet.onerror = () => reject(new Error("Stylesheet unavailable"));
          doc.head.append(sheet);
        });
      const position = () => window.getComputedStyle(body).position;
      assert(position() === "fixed", "Baseline consent lock did not reproduce");
      await load();
      assert(position() === "static", "Stale consent lock survived");
      window.scrollTo(0, 200);
      assert(window.scrollY === 200, "Document did not scroll");
      assert(
        message.isConnected &&
          frame.isConnected &&
          root.classList.contains("sp-message-open"),
        "Publisher consent state changed",
      );

      const dialog = doc.createElement("dialog");
      body.append(dialog);
      dialog.showModal();
      await until(() => position() === "fixed");
      dialog.close();
      await until(() => position() === "static");

      message.style.display = "block";
      await until(() => position() === "fixed");
      message.style.display = "none";
      await until(() => position() === "static");
      frame.id = "different-frame";
      await until(() => position() === "fixed");
      root.classList.remove("sp-message-open");
      await until(() => !root.hasAttribute("data-reader-wsj-scroll"));
    },
  ),
  check(
    "Article insertion keeps the native reading position below the preview",
    async (window, load) => {
      const doc = window.document;
      const source = doc.querySelector("#__NEXT_DATA__");
      assert(source, "Missing data script");
      const body = Array.from(
        { length: 12 },
        (_, index) => `Synthetic added paragraph ${index}.`,
      );
      source.textContent = payload(
        window.location.href,
        ["Opening paragraph.", ...body].join("\n"),
      );
      const footer = doc.createElement("footer");
      const reading = doc.createElement("p");
      reading.textContent = "Original text below the article";
      reading.style.minHeight = "1200px";
      footer.append(reading);
      doc.body.append(footer);
      doc.documentElement.style.setProperty("overflow-anchor", "none");
      window.scrollTo(0, Math.round(reading.getBoundingClientRect().top) + 36);
      const offset = reading.getBoundingClientRect().top;
      assert(window.scrollY > 0 && offset < 0, "Reading position unavailable");
      await load();
      assert(
        doc.querySelectorAll('[data-reader="completion"]').length === 12 &&
          reading.isConnected &&
          Math.abs(reading.getBoundingClientRect().top - offset) < 2,
        "Expanding the body shifted existing content in the viewport",
      );
      source.textContent = payload(
        window.location.href,
        "Opening paragraph.\nReplacement ending.",
      );
      await until(
        () => doc.querySelectorAll('[data-reader="completion"]').length === 1,
      );
      assert(
        Math.abs(reading.getBoundingClientRect().top - offset) < 2,
        "Reconciliation shifted existing content in the viewport",
      );
    },
  ),
];
