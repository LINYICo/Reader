import { assert, check, payload, sleep, until } from "./fixture.ts";

export const completionScenarios = [
  check(
    "Page data completes the delivered article and reconciles preview hydration",
    async (window, load) => {
      const doc = window.document;
      doc.querySelector("#__NEXT_DATA__")?.remove();
      const script = doc.createElement("script");
      script.id = "__NEXT_DATA__";
      script.type = "application/json";
      const page = {
        isSnippetView: true,
        isPreviewArticle: false,
        articleData: {
          __typename: "Article",
          canonicalUrl: new URL("/articles/fixture", window.location.href).href,
          headline: { text: "Fixture title" },
          flattenedBody: [
            { __typename: "ImageArticleBody", type: "image" },
            ...[
              "Opening paragraph.",
              "Second paragraph.",
              "Final paragraph.",
            ].map((text) => ({
              __typename: "ParagraphArticleBody",
              type: "paragraph",
              content: [{ text }],
            })),
          ],
        },
      };
      const write = () => {
        script.textContent = JSON.stringify({ props: { pageProps: page } });
      };
      write();
      doc.head.append(script);
      const originals = [...doc.querySelectorAll("article *")];
      await load();
      assert(
        doc.documentElement.dataset.readerReason === "page-data-preview-only",
        "Preview not diagnosed",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Preview was completed",
      );
      page.isSnippetView = false;
      write();
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      assert(
        doc.querySelectorAll('[data-reader="completion"]').length === 2,
        "Full delivered body not completed",
      );
      assert(
        originals.every((node) => node.isConnected),
        "Native nodes lost",
      );
      page.isSnippetView = true;
      write();
      await until(
        () =>
          doc.documentElement.dataset.readerReason === "page-data-preview-only",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Stale body remained",
      );
    },
  ),
  check(
    "Partial paragraph completion keeps links and restores native text on navigation",
    async (window, load) => {
      const doc = window.document;
      const paragraph = doc.querySelector("#anchor");
      const data = doc.querySelector("#__NEXT_DATA__");
      assert(paragraph && data, "Fixture missing");
      paragraph.replaceChildren();
      const link = doc.createElement("a");
      link.href = "#note";
      link.textContent = "Native opening link";
      paragraph.append(
        link,
        doc.createTextNode(" with enough text for an exact match…"),
      );
      const prefix = (paragraph.textContent ?? "").slice(0, -1);
      const nativeTail = paragraph.lastChild;
      const before = paragraph.innerHTML;
      let clicked = 0;
      link.addEventListener("click", (event) => {
        event.preventDefault();
        clicked++;
      });
      data.textContent = payload(
        "/articles/fixture",
        prefix + " plus its delivered ending.\nSecond paragraph.",
      );
      await load();
      assert(
        doc.documentElement.dataset.readerStatus === "enhanced",
        "Partial completion missing",
      );
      const addition = paragraph.querySelector('[data-reader="completion"]');
      assert(
        addition && nativeTail?.isConnected && link.isConnected,
        "Native nodes lost",
      );
      link.click();
      assert(clicked === 1, "Native link listener lost");
      await sleep(140);
      assert(
        paragraph.querySelector('[data-reader="completion"]') === addition,
        "Own mutation restarted completion",
      );
      window.history.pushState({}, "", "/video/restored");
      await until(() => doc.documentElement.dataset.readerStatus === "ignored");
      assert(
        paragraph.innerHTML === before && paragraph.lastChild === nativeTail,
        "Rollback changed native structure",
      );
    },
  ),
  check(
    "Failed DOM commits and post-commit audits restore native text",
    async (window, load) => {
      const doc = window.document;
      const paragraph = doc.querySelector<HTMLElement>("#anchor");
      const data = doc.querySelector("#__NEXT_DATA__");
      assert(paragraph && data, "Fixture missing");
      paragraph.textContent =
        "A sufficiently long native opening fragment ends here…";
      const prefix = (paragraph.textContent ?? "").slice(0, -1);
      data.textContent = payload(
        "/articles/fixture",
        prefix + " with more delivered text.\nSecond paragraph.",
      );
      const before = doc.body.innerHTML;
      paragraph.after = () => {
        throw new Error("Intentional DOM transaction probe");
      };
      await load();
      assert(
        doc.documentElement.dataset.readerStatus === "error",
        "Injected failure not contained",
      );
      assert(
        doc.body.innerHTML === before,
        "Failed transaction changed original markup",
      );
      Reflect.deleteProperty(paragraph, "after");
      const nativeText = paragraph.textContent;
      let failedAudits = 0;
      Object.defineProperty(paragraph, "textContent", {
        get() {
          if (doc.querySelector('[data-reader="completion"]')) {
            failedAudits++;
            throw new Error("Intentional post-commit audit probe");
          }
          return nativeText;
        },
      });
      data.textContent += " ";
      const auditBefore = doc.body.innerHTML;
      await until(() => failedAudits > 0);
      assert(
        doc.documentElement.dataset.readerStatus === "error" &&
          doc.body.innerHTML === auditBefore,
        "Post-commit audit failure retained writes or changed native text",
      );
    },
  ),
  check(
    "Native nodes, controls and media survive completion",
    async (window, load) => {
      const doc = window.document;
      const original = [...doc.querySelectorAll("article *")];
      const button = doc.querySelector<HTMLButtonElement>("#control");
      let clicked = 0;
      button?.addEventListener("click", () => clicked++);
      await load();
      assert(
        doc.documentElement.dataset.readerStatus === "enhanced",
        "Completion missing",
      );
      assert(
        original.every((node) => node.isConnected),
        "Original nodes replaced",
      );
      button?.click();
      assert(clicked === 1, "Listener lost");
      const image = doc.querySelector<HTMLImageElement>("#media");
      assert(image, "Image missing");
      await until(() => image.complete && image.naturalWidth > 0);
      assert(
        doc.querySelector("article")?.getBoundingClientRect().width,
        "Layout missing",
      );
      await sleep(120);
      assert(
        doc.querySelectorAll('[data-reader="completion"]').length === 2,
        "Repeated execution duplicated text",
      );
    },
  ),
  check("Complete native text stays unchanged", async (window, load) => {
    const doc = window.document;
    const anchor = doc.querySelector("#anchor");
    assert(anchor, "Anchor missing");
    for (const text of ["Second paragraph.", "Final paragraph."]) {
      const p = doc.createElement("p");
      p.textContent = text;
      anchor.parentElement?.append(p);
    }
    const before = doc.body.innerHTML;
    await load();
    assert(
      doc.documentElement.dataset.readerStatus === "native",
      "Native status missing",
    );
    assert(doc.body.innerHTML === before, "Native markup changed");
  }),
  check(
    "Missing or mismatched identity preserves the page",
    async (window, load) => {
      const doc = window.document;
      const node = doc.querySelector("#__NEXT_DATA__");
      assert(node, "Data missing");
      node.textContent = payload("/articles/other");
      const before = doc.body.innerHTML;
      await load();
      assert(
        doc.documentElement.dataset.readerStatus === "preserved",
        "Mismatch accepted",
      );
      assert(doc.body.innerHTML === before, "Failure changed page");
    },
  ),
  check("Embedded HTML is literal text", async (window, load) => {
    const doc = window.document;
    const data = doc.querySelector("#__NEXT_DATA__");
    assert(data, "Data missing");
    data.textContent = payload(
      "/articles/fixture",
      "Opening paragraph.\n<img src=x onerror=alert(1)>",
    );
    await load();
    const node = doc.querySelector('[data-reader="completion"]');
    assert(
      node?.textContent === "<img src=x onerror=alert(1)>" &&
        node.children.length === 0,
      "Markup interpreted",
    );
  }),
  check("Hydration reconciles only owned additions", async (window, load) => {
    const doc = window.document;
    const data = doc.querySelector("#__NEXT_DATA__");
    assert(data, "Data missing");
    data.textContent = "{}";
    await load();
    assert(
      doc.documentElement.dataset.readerStatus === "preserved",
      "Missing data accepted",
    );
    data.textContent = payload();
    await until(() => doc.documentElement.dataset.readerStatus === "enhanced");
    const anchor = doc.querySelector("#anchor");
    assert(anchor, "Native anchor missing");
    anchor.textContent = "Publisher changed the native text.";
    await until(() => doc.documentElement.dataset.readerStatus === "preserved");
    assert(
      doc.querySelectorAll('[data-reader="completion"]').length === 0,
      "Stale additions survived",
    );
    assert(anchor.isConnected, "Native anchor removed");
    anchor.textContent = "Opening paragraph.";
    await until(() => doc.documentElement.dataset.readerStatus === "enhanced");
    const original = doc.querySelector("article");
    assert(original, "Original article missing");
    const heading = doc.querySelector("h1");
    assert(heading, "Missing native headline");
    const replacement = doc.createElement("article");
    replacement.innerHTML = "<section><p>Opening paragraph.</p></section>";
    replacement.prepend(heading);
    original.before(replacement);
    await until(
      () =>
        replacement.querySelectorAll('[data-reader="completion"]').length === 2,
    );
    assert(
      !original.querySelector('[data-reader="completion"]'),
      "Previous target retained owned additions",
    );
    const native = doc.createElement("article");
    native.innerHTML =
      "<section><p>Opening paragraph.</p><p>Second paragraph.</p><p>Final paragraph.</p></section>";
    native.prepend(heading);
    const nativeMarkup = native.innerHTML;
    replacement.before(native);
    await until(() => doc.documentElement.dataset.readerStatus === "native");
    assert(
      !replacement.querySelector('[data-reader="completion"]') &&
        native.innerHTML === nativeMarkup,
      "Native replacement retained ownership or changed",
    );
  }),
  check(
    "Batched source moves and character data changes retain native nodes",
    async (window, load) => {
      const doc = window.document;
      const data = doc.querySelector("#__NEXT_DATA__");
      const anchor = doc.querySelector("#anchor");
      const control = doc.querySelector("#control");
      assert(data && anchor && control, "Fixture missing");
      await load();
      const wrapper = doc.createElement("div");
      data.remove();
      wrapper.append(data);
      doc.head.append(wrapper);
      assert(data.firstChild, "Source text missing");
      data.firstChild.nodeValue = payload(
        "/articles/fixture",
        "Opening paragraph.\nBatched ending.",
      );
      await until(
        () =>
          doc.querySelector('[data-reader="completion"]')?.textContent ===
          "Batched ending.",
      );
      assert(
        doc.querySelectorAll('[data-reader="completion"]').length === 1,
        "Duplicate completion",
      );
      assert(anchor.firstChild, "Native text missing");
      anchor.firstChild.nodeValue = "Publisher edited the native opening.";
      await until(
        () => doc.documentElement.dataset.readerStatus === "preserved",
      );
      assert(
        !doc.querySelector('[data-reader="completion"]'),
        "Stale addition retained",
      );
      assert(anchor.isConnected && control.isConnected, "Native nodes lost");
    },
  ),
  check(
    "Publisher adoption preserves controls and transfers completion ownership",
    async (window, load) => {
      const doc = window.document;
      const data = doc.querySelector("#__NEXT_DATA__");
      assert(data, "Data missing");
      await load();
      const adopted = [...doc.querySelectorAll('[data-reader="completion"]')];
      assert(adopted.length === 2, "Completion missing");
      for (const node of adopted) node.removeAttribute("data-reader");
      data.textContent = payload();
      await until(() => doc.documentElement.dataset.readerStatus === "native");
      assert(
        adopted.every((node) => node.isConnected),
        "Adopted paragraphs removed",
      );
      data.textContent = payload(
        "/articles/fixture",
        "Opening paragraph.\nSecond paragraph.\nFinal paragraph.\nAdditional ending.",
      );
      await until(
        () => doc.documentElement.dataset.readerStatus === "enhanced",
      );
      const addition = doc.querySelector('[data-reader="completion"]');
      assert(addition, "New completion missing");
      const control = doc.createElement("button");
      control.setAttribute("aria-label", "Publisher control");
      let clicks = 0;
      control.addEventListener("click", () => clicks++);
      addition.append(control);
      window.history.pushState({}, "", "/video/adopted");
      await until(() => doc.documentElement.dataset.readerStatus === "ignored");
      assert(
        addition.isConnected && control.isConnected,
        "Publisher content removed",
      );
      control.click();
      assert(clicks === 1, "Publisher listener lost");
    },
  ),
];
