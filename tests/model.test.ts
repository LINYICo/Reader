import assert from "node:assert/strict";
import { test } from "bun:test";
import { articleAddress, decide, canAnchor, normalize } from "../src/model.ts";
const href = "https://cn.wsj.com/articles/current";
const text = [
  "First native paragraph.",
  "Second delivered paragraph.",
  "Third delivered paragraph.",
];
const candidate = { headline: "Title", paragraphs: text };

test("text normalization keeps ordinary spaces and collapses mixed Unicode whitespace", () => {
  assert.equal(normalize("A normal sentence."), "A normal sentence.");
  assert.equal(
    normalize("\uFEFF Cafe\u0301\u2009is\n a \t\u00A0word.\r\n"),
    "Café is a word.",
  );
});

test("article addresses ignore tracking and retain origin identity", () => {
  assert.equal(articleAddress(href + "?campaign=1#note", href), href);
  assert.equal(articleAddress("javascript:alert(1)", href), null);
  assert.notEqual(
    articleAddress("https://other.example/articles/current", href),
    href,
  );
});
test("only exact native paragraph prefixes can be completed", () => {
  assert.equal(decide([text[0] ?? ""], [candidate], "Title").kind, "append");
  assert.equal(decide(text, [candidate], "Title").kind, "native");
  for (const native of [
    [],
    ["Different paragraph."],
    ["First native paragraph…"],
    [...text, "Extra native text"],
  ])
    assert.equal(decide(native, [candidate], "Title").kind, "preserved");
  const unicode = {
    headline: "Title",
    paragraphs: [
      "Café with enough original paragraph text for a verified ending.",
    ],
  };
  const partial = " \tCafe\u0301\u00a0with  enough original paragraph text…  ";
  assert.ok(canAnchor(partial, unicode));
  assert.equal(decide([partial], [unicode], "Title").kind, "append");
  assert.equal(decide(["", partial], [unicode], "Title").kind, "append");
});
test("matching duplicate bodies coalesce while conflicting bodies and headlines preserve the page", () => {
  assert.equal(
    decide(
      [text[0] ?? ""],
      [candidate, { ...candidate, paragraphs: [...text] }],
      "Title",
    ).kind,
    "append",
  );
  assert.deepEqual(
    decide(
      [text[0] ?? ""],
      [
        candidate,
        { headline: "Title", paragraphs: [text[0] ?? "", "Different ending."] },
      ],
      "Title",
    ),
    { kind: "preserved", reason: "conflicting-body-data" },
  );
  for (const title of ["Different title", "  "])
    assert.equal(decide([text[0] ?? ""], [candidate], title).kind, "preserved");
  assert.equal(decide([text[0] ?? ""], [], "Title").kind, "preserved");
});
