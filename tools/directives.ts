import { file, Glob } from "bun";

const forbidden = new RegExp(
  "(?:eslint|oxlint)" + "-(?:disable|enable)|@ts-" + "(?:ignore|nocheck)",
  "u",
);
const sources = new Glob("{src,tools,tests}/**/*.ts");
for await (const path of sources.scan({ dot: true })) {
  const source = await file(path).text();
  if (forbidden.test(source))
    throw new Error(`Inline quality directive is prohibited: ${path}`);
  if (path.startsWith("tests/") && /from\s+["']node:test["']/u.test(source))
    throw new Error(`Use native bun:test APIs: ${path}`);
}
console.log("No inline quality overrides");
