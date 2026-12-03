import assert from "node:assert/strict";
import { test } from "bun:test";
import fc from "fast-check";
import { decide, normalize } from "../src/model.ts";
import { createCompletion } from "../src/page.ts";
import { page, href, source } from "./fixtures.ts";

const words = fc.array(
  fc.constantFrom(
    "alpha",
    "é",
    "e\u0301",
    "中文",
    "🙂",
    "𠮷",
    "&",
    "<literal>",
  ),
  { minLength: 1, maxLength: 8 },
);
const paragraphs = fc
  .array(words, { minLength: 2, maxLength: 6 })
  .map((items) =>
    items.map((item, index) =>
      normalize(`Paragraph ${index} ${item.join(" ")}`),
    ),
  );

test("generated native prefixes append exactly their verified suffix and reject divergence", () => {
  fc.assert(
    fc.property(paragraphs, fc.nat(), (body, value) => {
      const count = (value % (body.length - 1)) + 1;
      const candidate = { headline: "Article title", paragraphs: body };
      const native = body
        .slice(0, count)
        .map((text) => `\n${text.normalize("NFD").replaceAll(" ", " \t ")}  `);
      const result = decide(native, [candidate], candidate.headline);
      assert.equal(result.kind, "append");
      if (result.kind === "append")
        assert.deepEqual(result.paragraphs, body.slice(count));
      native[count - 1] += " diverged";
      assert.equal(
        decide(native, [candidate], candidate.headline).kind,
        "preserved",
      );
    }),
    { numRuns: 200 },
  );
});

test("generated bodies reconcile idempotently and rollback preserves publisher-adopted additions", () => {
  fc.assert(
    fc.property(paragraphs, fc.integer({ min: 1, max: 4 }), (body, repeats) => {
      const { dom, document, script } = page();
      try {
        const anchor = document.querySelector("p");
        assert.ok(anchor);
        anchor.textContent = body[0] ?? "";
        script.textContent = JSON.stringify(source(body.join("\n")));
        const completion = createCompletion(document);
        const signal = new AbortController().signal;
        for (let index = 0; index < repeats; index++) {
          assert.equal(completion.reconcile(href, signal).status, "enhanced");
          assert.equal(
            document.querySelectorAll('[data-reader="completion"]').length,
            body.length - 1,
          );
        }
        const adopted = document.querySelector('[data-reader="completion"]');
        assert.ok(adopted);
        adopted.setAttribute("data-publisher", "adopted");
        completion.reset();
        completion.reset();
        assert.ok(anchor.isConnected && adopted.isConnected);
        assert.equal(
          document.querySelectorAll('[data-reader="completion"]').length,
          1,
        );
        assert.equal(anchor.textContent, body[0]);
      } finally {
        dom.window.close();
      }
    }),
    { numRuns: 50 },
  );
});
