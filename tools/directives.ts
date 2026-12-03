import * as fs from "node:fs/promises";
import * as path from "node:path";

const forbidden = new RegExp(
  "(?:eslint|oxlint)" + "-(?:disable|enable)|@ts-" + "(?:ignore|nocheck)",
  "u",
);
async function check(directory: string): Promise<void> {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await check(file);
    else if (entry.name.endsWith(".ts")) {
      const source = await fs.readFile(file, "utf8");
      if (forbidden.test(source))
        throw new Error(`Inline quality directive is prohibited: ${file}`);
      if (
        directory.startsWith("tests") &&
        /from\s+["']node:test["']/u.test(source)
      )
        throw new Error(`Use native bun:test APIs: ${file}`);
    }
  }
}
for (const directory of ["src", "tools", "tests"]) await check(directory);
console.log("No inline quality overrides");
